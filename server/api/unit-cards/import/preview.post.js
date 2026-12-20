import { handleApiRequest, okResponse, AppError } from '../../../utils/errors.js'
import { parseBankStatementExcelBuffer } from '../../../services/bank-statement.service.js'
import { getPrimaryBuildingOrThrow } from '../../../services/context.service.js'
import { detectBankNameByCard } from '#shared/utils/bank-card.js'
import prisma from '../../../utils/prisma.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const parts = await readMultipartFormData(event)
  const filePart = parts?.find((p) => p.name === 'file' && p.filename)

  if (!filePart) {
    throw new AppError('FILE_REQUIRED', 'انتخاب فایل Excel صورت‌حساب بانک (.xlsx) الزامی است.', 400)
  }

  const parsed = await parseBankStatementExcelBuffer(filePart.data, filePart.filename)
  const building = await getPrimaryBuildingOrThrow()

  // دریافت کارت‌های ثبت‌شده فعلی در دیتابیس برای تشخیص خودکار موارد قبلی
  const existingCards = await prisma.unitBankCard.findMany({
    where: { deletedAt: null, unit: { buildingId: building.id, deletedAt: null } },
    include: { unit: { select: { id: true, unitNumber: true, ownerName: true, residentName: true } } }
  })
  const cardLookup = new Map()
  const ibanLookup = new Map()
  for (const c of existingCards) {
    if (c.cardNumber && !cardLookup.has(c.cardNumber)) cardLookup.set(c.cardNumber, c)
    if (c.iban && !ibanLookup.has(c.iban.toUpperCase())) ibanLookup.set(c.iban.toUpperCase(), c)
  }

  // گروه‌بندی و یکتاسازی بر اساس شماره کارت مبدأ / سپرده مبدأ / شبای مبدأ
  const grouped = new Map()
  for (const r of parsed.rows) {
    const key = r.sourceCard
      ? `CARD:${r.sourceCard}`
      : (r.sourceAccount ? `ACC:${r.sourceAccount}` : (r.sourceIban ? `IBAN:${r.sourceIban}` : null))
    if (!key) continue

    if (!grouped.has(key)) {
      const existing = r.sourceCard
        ? cardLookup.get(r.sourceCard)
        : (r.sourceIban ? ibanLookup.get(r.sourceIban.toUpperCase()) : null)

      grouped.set(key, {
        key,
        identifierType: r.sourceCard ? 'CARD' : (r.sourceAccount ? 'ACCOUNT' : 'IBAN'),
        cardNumber: r.sourceCard || r.sourceAccount || '',
        iban: r.sourceIban || '',
        bankName: r.sourceCard ? detectBankNameByCard(r.sourceCard) : (r.sourceAccount ? 'بانک مهر ایران' : ''),
        senderName: r.senderName || '',
        isSharedGateway: Boolean(r.isSharedGateway),
        txCount: 0,
        totalAmount: 0n,
        lastDateText: r.transactionTimeText || r.transactionDateText || '',
        deposits: [],
        sampleTrackingCode: r.trackingCode || r.depositOrderNo || '',
        alreadyRegistered: Boolean(existing),
        registeredUnitNumber: existing?.unit?.unitNumber || null,
        registeredPartyType: existing?.partyType || null,
        unitId: existing?.unitId || '',
        partyType: existing?.partyType || 'RESIDENT',
        holderName: existing?.holderName || r.senderName || '',
        selected: false
      })
    }

    const item = grouped.get(key)
    item.txCount += 1
    item.totalAmount += BigInt(r.amount || 0)
    item.deposits.push({
      dateTimeText: r.transactionTimeText || r.transactionDateText || '',
      amount: String(r.amount || '0'),
      trackingCode: r.trackingCode || r.depositOrderNo || ''
    })
  }

  const items = Array.from(grouped.values())
    .sort((a, b) => Number(a.isSharedGateway) - Number(b.isSharedGateway) || Number(a.alreadyRegistered) - Number(b.alreadyRegistered) || b.txCount - a.txCount)
    .map((item) => ({
      ...item,
      totalAmount: item.totalAmount.toString()
    }))

  return okResponse({
    fileName: parsed.fileName,
    statementAccount: parsed.statementAccount,
    dateRangeText: parsed.dateRangeText,
    summary: {
      totalDeposits: parsed.totalDeposits,
      uniqueIdentifiers: items.length,
      alreadyRegisteredCount: items.filter((i) => i.alreadyRegistered).length,
      newIdentifiersCount: items.filter((i) => !i.alreadyRegistered && !i.isSharedGateway).length,
      sharedGatewayCount: items.filter((i) => i.isSharedGateway).length
    },
    items
  })
}))
