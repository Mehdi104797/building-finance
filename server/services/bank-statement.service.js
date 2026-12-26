import ExcelJS from 'exceljs'
import prisma from '../utils/prisma.js'
import { computeSha256 } from '../utils/storage.js'
import { getPrimaryBuildingOrThrow, resolveOpenPeriodForDate } from './context.service.js'
import { normalizePersianText } from './unit-import.service.js'
import { categoryRepository } from '../repositories/category.repository.js'
import { unitCardRepository } from '../repositories/unit-card.repository.js'
import { computeFifoAllocations, paymentService } from './payment.service.js'
import { nextDocumentNumber } from '../utils/sequence.js'
import { writeAuditLog } from '../utils/audit.js'
import { AppError } from '../utils/errors.js'
import { normalizeDigitsToLatin, parseBigIntRial } from '#shared/utils/money.js'
import { jalaliToUtcDate, toJalaliParts } from '#shared/utils/jalali.js'
import { detectBankNameByCard } from '#shared/utils/bank-card.js'

const SHARED_PAYMENT_GATEWAY_IBANS = new Set([
  'IR420610000004001003890980'
])

function cellToString(value) {
  if (value === null || value === undefined) return ''
  if (typeof value === 'object') {
    if ('result' in value) return cellToString(value.result)
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((t) => t.text || '').join('')
    }
    if ('text' in value) return String(value.text ?? '')
    if (value instanceof Date) return value.toISOString()
  }
  return String(value)
}

/**
 * استخراج هوشمند اطلاعات از متن «توضیح» صورت‌حساب بانک مهر ایران (همراه‌بانک)
 * پوشش کامل ۴ الگوی واقعی:
 * 1) انتقال از <16رقمی> به <16رقمی> با کدرهگیری <کد>
 * 2) انتقال وجه از <16رقمی> به کارت <16رقمی> به <شماره حساب 18رقمی> کد رهگیری <کد>
 * 3) انتقال وجه اینترنتی از سپرده <18رقمی> به سپرده <18رقمی>
 * 4) دستور پرداخت وارده <شماره واریز> ... ش ف<IR...>پ<کد20رقمی><نام فرستنده>
 */
export function parseBankDescription(rawDesc, statementAccount = '') {
  const clean = normalizeDigitsToLatin(normalizePersianText(rawDesc))

  const result = {
    transferKind: 'OTHER',
    transferKindLabel: 'سایر واریزها',
    sourceCard: null,
    destinationCard: null,
    sourceAccount: null,
    destinationAccount: null,
    sourceIban: null,
    trackingCode: null,
    depositOrderNo: null,
    senderName: null,
    isSharedGateway: false
  }

  // الگوی ۱ و ۲: کارت به کارت (با یا بدون شماره حساب مقصد)
  const c2cMatch = clean.match(/از\s*(\d{16})\s*به\s*(?:کارت\s*)?(\d{16})(?:\s*به\s*(\d{12,24}))?/)
  if (c2cMatch) {
    result.transferKind = 'CARD_TO_CARD'
    result.transferKindLabel = 'کارت به کارت'
    result.sourceCard = c2cMatch[1]
    result.destinationCard = c2cMatch[2]
    if (c2cMatch[3]) result.destinationAccount = c2cMatch[3]
    else if (statementAccount) result.destinationAccount = statementAccount

    const trackMatch = clean.match(/کد\s*رهگ[یي]ر[یي]\s*:?\s*(\d+)/i)
    if (trackMatch) result.trackingCode = trackMatch[1]
    return result
  }

  // الگوی ۳: انتقال وجه از سپرده به سپرده
  const accMatch = clean.match(/از\s*سپرده\s*(\d{10,24})\s*به\s*سپرده\s*(\d{10,24})/)
  if (accMatch) {
    result.transferKind = 'ACCOUNT_TRANSFER'
    result.transferKindLabel = 'انتقال از سپرده'
    result.sourceAccount = accMatch[1]
    result.destinationAccount = accMatch[2]
    const trackMatch = clean.match(/کد\s*رهگ[یي]ر[یي]\s*:?\s*(\d+)/i)
    if (trackMatch) result.trackingCode = trackMatch[1]
    return result
  }

  // الگوی ۴: دستور پرداخت وارده / پایا / ساتنا (دارای ش ف و شبا و پ)
  if (clean.includes('دستور پرداخت') || /IR\d{24}/i.test(clean)) {
    result.transferKind = 'PAYMENT_ORDER'
    result.transferKindLabel = 'دستور پرداخت (شبا/پایا)'

    const ibanMatch = clean.match(/(?:ش\s*ف\s*)?(IR\d{24})/i)
    if (ibanMatch) {
      result.sourceIban = ibanMatch[1].toUpperCase()
      if (SHARED_PAYMENT_GATEWAY_IBANS.has(result.sourceIban)) {
        result.isSharedGateway = true
      }
    }

    const orderMatch = clean.match(/ش\s*وار[یي]ز\s*(\d+)/i) || clean.match(/دستور\s*پرداخت\s*وارده\s*(\d+)/i)
    if (orderMatch) result.depositOrderNo = orderMatch[1]

    // کد پیگیری ۲۰ رقمی بعد از حرف «پ»
    const payRefMatch = clean.match(/پ\s*(\d{12,26})(.*)$/)
    if (payRefMatch) {
      result.trackingCode = payRefMatch[1]
      const tailName = (payRefMatch[2] || '').trim()
      if (tailName) result.senderName = tailName
    } else if (result.depositOrderNo) {
      result.trackingCode = result.depositOrderNo
    }

    if (statementAccount) result.destinationAccount = statementAccount
    return result
  }

  // استخراج عمومی کد رهگیری یا شبا در حالت سایر
  const genericIban = clean.match(/(IR\d{24})/i)
  if (genericIban) result.sourceIban = genericIban[1].toUpperCase()
  const genericTrack = clean.match(/کد\s*رهگ[یي]ر[یي]\s*:?\s*(\d+)/i)
  if (genericTrack) result.trackingCode = genericTrack[1]
  if (statementAccount) result.destinationAccount = statementAccount
  return result
}

function parseTransactionDateTime(text) {
  const clean = normalizeDigitsToLatin(String(text ?? '')).replace(/\s+/g, ' ').trim()
  const dateMatch = clean.match(/(\d{4}\/\d{1,2}\/\d{1,2})/)
  const timeMatch = clean.match(/(\d{1,2}:\d{2})/)
  let occurredAt = null
  if (dateMatch) {
    try {
      occurredAt = jalaliToUtcDate(dateMatch[1])
    } catch {
      occurredAt = null
    }
  }
  return {
    transactionDateText: dateMatch ? dateMatch[1] : '',
    transactionTimeText: clean,
    timeOnly: timeMatch ? timeMatch[1] : '',
    occurredAt
  }
}

export function computeStatementFingerprint({ statementAccount, occurredAtText, amount, trackingCode, depositOrderNo, sourceCard, sourceAccount, sourceIban }) {
  const payload = [
    statementAccount || '',
    normalizeDigitsToLatin(occurredAtText || '').replace(/\s+/g, ' ').trim(),
    String(amount),
    trackingCode || '',
    depositOrderNo || '',
    sourceCard || '',
    sourceAccount || '',
    sourceIban || ''
  ].join('|')
  return computeSha256(Buffer.from(payload, 'utf8'))
}

/**
 * تجزیه خالص فایل Excel صورت‌حساب بانک مهر ایران (حذف ردیف‌های ادغام‌شده تکراری و فیلتر فقط «واریز»)
 */
export async function parseBankStatementExcelBuffer(buffer, fileName = 'statement.xlsx') {
  const fileSha256 = computeSha256(buffer)
  const workbook = new ExcelJS.Workbook()
  try {
    await workbook.xlsx.load(buffer)
  } catch {
    throw new AppError('INVALID_EXCEL', 'فایل ارسال‌شده یک فایل معتبر Excel (.xlsx) نیست.', 400)
  }

  const ws = workbook.worksheets[0]
  if (!ws || ws.rowCount < 2) {
    throw new AppError('EMPTY_EXCEL', 'فایل صورت‌حساب خالی است.', 400)
  }

  // استخراج شماره حساب و بازه تاریخ از هدر ردیف‌های ۱ تا ۴
  let statementAccount = ''
  let dateRangeText = ''
  for (let r = 1; r <= Math.min(ws.rowCount, 6); r++) {
    const row = ws.getRow(r)
    for (let c = 1; c <= Math.min(ws.columnCount, 15); c++) {
      const txt = normalizeDigitsToLatin(normalizePersianText(cellToString(row.getCell(c).value)))
      if (!statementAccount && txt.includes('شماره حساب')) {
        const m = txt.match(/(\d{10,24})/)
        if (m) statementAccount = m[1]
      }
      if (!dateRangeText && txt.includes('از تاریخ')) {
        dateRangeText = txt
      }
    }
  }

  // تشخیص پویای شماره ستون‌های اصلی از سطر هدر (سطری که «توضیح» و «نوع» دارد)
  let headerRowIdx = 0
  let cols = { seq: 1, desc: 2, amount: 7, type: 9, time: 10, balance: 12 }
  for (let r = 1; r <= Math.min(ws.rowCount, 10); r++) {
    const row = ws.getRow(r)
    const found = {}
    for (let c = 1; c <= Math.min(ws.columnCount, 15); c++) {
      const t = normalizePersianText(cellToString(row.getCell(c).value))
      if (!t) continue
      if (found.seq === undefined && t === 'ردیف') found.seq = c
      else if (found.desc === undefined && t.includes('توضیح')) found.desc = c
      else if (found.amount === undefined && t.includes('مبلغ')) found.amount = c
      else if (found.type === undefined && t === 'نوع') found.type = c
      else if (found.time === undefined && (t.includes('زمان') || t.includes('تاریخ'))) found.time = c
      else if (found.balance === undefined && t.includes('مانده')) found.balance = c
    }
    if (found.desc && found.type && found.amount) {
      headerRowIdx = r
      cols = { ...cols, ...found }
      break
    }
  }

  const seenSeq = new Set()
  const deposits = []
  let withdrawalsSkipped = 0

  for (let r = (headerRowIdx || 6) + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r)
    const seqRaw = normalizeDigitsToLatin(cellToString(row.getCell(cols.seq).value).trim())
    if (!/^\d+$/.test(seqRaw)) continue
    if (seenSeq.has(seqRaw)) continue // جلوگیری از تکرار ردیف‌های ادغام‌شده (merged 2-row blocks)
    seenSeq.add(seqRaw)

    const rawDesc = cellToString(row.getCell(cols.desc).value).replace(/\s+/g, ' ').trim()
    const amountRaw = cellToString(row.getCell(cols.amount).value).trim()
    const typeRaw = normalizePersianText(cellToString(row.getCell(cols.type).value))
    const timeRaw = cellToString(row.getCell(cols.time).value).trim()
    const balanceRaw = cellToString(row.getCell(cols.balance).value).trim()

    if (!rawDesc && !amountRaw) continue

    // فیلتر فقط نوع «واریز»
    if (!typeRaw.includes('واریز')) {
      withdrawalsSkipped += 1
      continue
    }

    let amountBig = 0n
    try {
      amountBig = parseBigIntRial(amountRaw)
    } catch {
      continue
    }
    if (amountBig <= 0n) continue

    const parsedDesc = parseBankDescription(rawDesc, statementAccount)
    const dt = parseTransactionDateTime(timeRaw)
    const fingerprint = computeStatementFingerprint({
      statementAccount,
      occurredAtText: dt.transactionTimeText,
      amount: amountBig,
      trackingCode: parsedDesc.trackingCode,
      depositOrderNo: parsedDesc.depositOrderNo,
      sourceCard: parsedDesc.sourceCard,
      sourceAccount: parsedDesc.sourceAccount,
      sourceIban: parsedDesc.sourceIban
    })

    deposits.push({
      rowNumber: Number(seqRaw),
      amount: amountBig.toString(),
      balanceAfter: balanceRaw ? parseBigIntRial(balanceRaw).toString() : null,
      transactionDateText: dt.transactionDateText,
      transactionTimeText: dt.transactionTimeText,
      occurredAt: dt.occurredAt,
      rawDescription: rawDesc,
      fingerprint,
      ...parsedDesc
    })
  }

  return {
    fileName,
    fileSha256,
    sheetName: ws.name,
    statementAccount,
    dateRangeText,
    totalDeposits: deposits.length,
    withdrawalsSkipped,
    rows: deposits
  }
}

export const bankStatementService = {
  /**
   * پیش‌نمایش واریزهای استخراج‌شده همراه:
   * 1) تشخیص خودکار ردیف‌هایی که قبلاً ثبت شده‌اند (fingerprint)
   * 2) تطابق خودکار با کارت‌های بانکی واحدها (UnitBankCard) و سابقه قبلی
   */
  async previewExcel(buffer, fileName = 'statement.xlsx') {
    const parsed = await parseBankStatementExcelBuffer(buffer, fileName)
    const building = await getPrimaryBuildingOrThrow()

    const fingerprints = parsed.rows.map((r) => r.fingerprint)

    const [savedEntries, knownCards, historyBySource] = await Promise.all([
      prisma.bankStatementEntry.findMany({
        where: { fingerprint: { in: fingerprints } },
        include: { unit: { select: { id: true, unitNumber: true } } }
      }),
      prisma.unitBankCard.findMany({
        where: { deletedAt: null, unit: { buildingId: building.id, deletedAt: null } },
        include: { unit: { select: { id: true, unitNumber: true, ownerName: true, residentName: true } } }
      }),
      prisma.bankStatementEntry.findMany({
        where: {
          unitId: { not: null },
          OR: [
            { sourceCard: { not: null } },
            { sourceAccount: { not: null } }
          ]
        },
        select: { sourceCard: true, sourceAccount: true, unitId: true, partyType: true },
        orderBy: { createdAt: 'desc' }
      })
    ])

    const savedMap = new Map(savedEntries.map((e) => [e.fingerprint, e]))
    const cardMatchesMap = new Map()
    for (const c of knownCards) {
      if (!c.cardNumber) continue
      const list = cardMatchesMap.get(c.cardNumber) || []
      if (!list.some((x) => x.unitId === c.unitId)) list.push(c)
      cardMatchesMap.set(c.cardNumber, list)
    }

    const histAccountMap = new Map()
    for (const h of historyBySource) {
      if (h.sourceAccount && !histAccountMap.has(h.sourceAccount)) {
        histAccountMap.set(h.sourceAccount, { unitId: h.unitId, partyType: h.partyType || 'RESIDENT' })
      }
      if (h.sourceCard && !histAccountMap.has(h.sourceCard)) {
        histAccountMap.set(h.sourceCard, { unitId: h.unitId, partyType: h.partyType || 'RESIDENT' })
      }
    }

    const gatewaySettings = await prisma.appSetting.findMany({
      where: { buildingId: building.id, key: { in: ['apartemana_ibans', 'apartemana_keywords'] } }
    })
    const ibanSetting = gatewaySettings.find((s) => s.key === 'apartemana_ibans')?.value || ''
    const kwSetting = gatewaySettings.find((s) => s.key === 'apartemana_keywords')?.value || ''
    const gatewayIds = new Set(
      [
        ...SHARED_PAYMENT_GATEWAY_IBANS,
        ...ibanSetting.split(/[\s,;،]+/).map((s) => s.trim().toUpperCase()).filter(Boolean)
      ]
    )
    const gatewayKeywords = kwSetting
      ? kwSetting.split(/[\n,;،]+/).map((s) => normalizePersianText(s).trim()).filter(Boolean)
      : [normalizePersianText('مکعب هوشمند پویا')]

    const isGatewayRow = (r) => {
      if (r.isSharedGateway) return true
      if (r.sourceIban && gatewayIds.has(r.sourceIban.toUpperCase())) return true
      if (r.sourceCard && gatewayIds.has(r.sourceCard)) return true
      if (r.sourceAccount && gatewayIds.has(r.sourceAccount)) return true
      const descNorm = normalizePersianText(`${r.senderName || ''} ${r.rawDescription || ''}`)
      return gatewayKeywords.some((kw) => kw && descNorm.includes(kw))
    }

    const rows = parsed.rows.map((r) => {
      const sharedGw = isGatewayRow(r)
      const saved = savedMap.get(r.fingerprint)
      if (saved) {
        return {
          ...r,
          isSharedGateway: sharedGw,
          status: 'ALREADY_SAVED',
          unitId: saved.unitId || '',
          partyType: saved.partyType || 'RESIDENT',
          matchedBy: 'سابقه ثبت‌شده قبلی',
          saveCardToUnit: false,
          selected: false
        }
      }

      const matchedCards = r.sourceCard ? (cardMatchesMap.get(r.sourceCard) || []) : []
      if (matchedCards.length > 1) {
        return {
          ...r,
          isSharedGateway: sharedGw,
          status: 'SHARED_MULTI_UNIT_CARD',
          unitId: '',
          partyType: 'RESIDENT',
          matchedBy: `کارت مشترک بین ${matchedCards.length} واحد — لطفاً دستی انتخاب کنید`,
          sharedUnitIds: matchedCards.map((c) => c.unitId),
          saveCardToUnit: false,
          selected: false
        }
      }
      if (matchedCards.length === 1) {
        const knownCard = matchedCards[0]
        return {
          ...r,
          isSharedGateway: sharedGw,
          status: 'MATCHED_BY_CARD',
          unitId: knownCard.unitId,
          partyType: knownCard.partyType,
          matchedBy: `پیشنهاد: کارت ثبت‌شده (${knownCard.holderName})`,
          saveCardToUnit: false,
          selected: false
        }
      }

      const histMatch = (r.sourceCard && histAccountMap.get(r.sourceCard))
        || (r.sourceAccount && histAccountMap.get(r.sourceAccount))
      if (histMatch) {
        return {
          ...r,
          isSharedGateway: sharedGw,
          status: 'MATCHED_BY_HISTORY',
          unitId: histMatch.unitId,
          partyType: histMatch.partyType,
          matchedBy: 'پیشنهاد: تشخیص از صورت‌حساب قبلی',
          saveCardToUnit: false,
          selected: false
        }
      }

      return {
        ...r,
        isSharedGateway: sharedGw,
        status: 'NEW',
        unitId: '',
        partyType: 'RESIDENT',
        matchedBy: '',
        saveCardToUnit: false,
        selected: false
      }
    })

    return {
      ...parsed,
      summary: {
        totalDeposits: rows.length,
        alreadySavedCount: rows.filter((r) => r.status === 'ALREADY_SAVED').length,
        autoMatchedCount: rows.filter((r) => r.status === 'MATCHED_BY_CARD' || r.status === 'MATCHED_BY_HISTORY').length,
        remainingCount: rows.filter((r) => r.status === 'NEW').length
      },
      rows
    }
  },

  /**
   * ذخیره اتمیک موارد تأییدشده توسط کاربر:
   * - درج در bank_statement_entries (جلوگیری از نمایش دوباره در ایمپورت بعدی)
   * - ذخیره کارت بانکی ۱۶ رقمی در unit_bank_cards (در صورت انتخاب)
   * - ثبت هم‌زمان پرداخت واحد (INCOME / UNIT_PAYMENT / POSTED) و تخصیص FIFO (در صورت انتخاب)
   */
  async commitRows({ accountId = null, createPayments = true, rows }) {
    return prisma.$transaction(async (tx) => {
      const building = await getPrimaryBuildingOrThrow(tx)

      let chargeCategory = null
      if (createPayments) {
        if (!accountId) {
          throw new AppError('ACCOUNT_REQUIRED', 'برای ثبت هم‌زمان پرداخت‌ها در دفتر مالی، انتخاب حساب مقصد الزامی است.', 400)
        }
        chargeCategory = await categoryRepository.findByCode(building.id, 'INC_UNIT_CHARGE', tx)
        if (!chargeCategory) {
          chargeCategory = await categoryRepository.create(
            {
              buildingId: building.id,
              name: 'شارژ دریافتی واحدها',
              code: 'INC_UNIT_CHARGE',
              type: 'INCOME',
              isSystem: true,
              sortOrder: 1
            },
            tx
          )
        }
      }

      let savedCount = 0
      let skippedCount = 0
      let cardsAdded = 0
      let paymentsCreated = 0
      let incomesCreated = 0
      let miscIncomeCategory = null
      if (createPayments) {
        miscIncomeCategory = await categoryRepository.findByCode('INC_MISC', tx)
        if (!miscIncomeCategory) {
          miscIncomeCategory = await tx.financialCategory.findFirst({
            where: { type: 'INCOME', code: { not: 'INC_UNIT_CHARGE' }, deletedAt: null },
            orderBy: { sortOrder: 'asc' }
          })
        }
        if (!miscIncomeCategory) {
          miscIncomeCategory = await categoryRepository.create(
            {
              name: 'درآمدهای متفرقه',
              code: 'INC_MISC',
              type: 'INCOME',
              isSystem: false,
              sortOrder: 99
            },
            tx
          )
        }
      }

      for (const row of rows) {
        const dup = await tx.bankStatementEntry.findUnique({
          where: { fingerprint: row.fingerprint }
        })
        if (dup) {
          skippedCount += 1
          continue
        }

        const unit = row.unitId
          ? await tx.unit.findFirst({ where: { id: row.unitId, buildingId: building.id, deletedAt: null } })
          : null

        const amountBig = parseBigIntRial(row.amount)
        const occurredAt = row.occurredAt ? new Date(row.occurredAt) : new Date()
        const partyType = row.partyType === 'OWNER' ? 'OWNER' : 'RESIDENT'

        // ذخیره کارت ۱۶ رقمی مبدأ برای واحد انتخاب‌شده جهت تشخیص خودکار دفعات بعد
        if (unit && row.saveCardToUnit && row.sourceCard && /^\d{16}$/.test(row.sourceCard)) {
          const existingCard = await tx.unitBankCard.findFirst({
            where: {
              unitId: unit.id,
              partyType,
              cardNumber: row.sourceCard,
              deletedAt: null
            }
          })
          if (!existingCard) {
            const holder = partyType === 'OWNER'
              ? (unit.ownerName || `مالک واحد ${unit.unitNumber}`)
              : (unit.residentName || `ساکن واحد ${unit.unitNumber}`)
            await unitCardRepository.create(
              {
                unitId: unit.id,
                partyType,
                holderName: holder,
                cardNumber: row.sourceCard,
                bankName: detectBankNameByCard(row.sourceCard) || null,
                note: 'استخراج‌شده از صورت‌حساب بانکی'
              },
              tx
            )
            cardsAdded += 1
          }
        }

        // ثبت پرداخت واقعی یا درآمد متفرقه (یا هر دو در حالت تقسیم) در دفتر کل مرکزی
        let transactionId = null
        if (createPayments && accountId && (unit || row.isMiscIncome)) {
          const period = await resolveOpenPeriodForDate(building.id, occurredAt, null, tx)
          const j = toJalaliParts(occurredAt)
          const method = row.transferKind === 'CARD_TO_CARD' ? 'CARD_TO_CARD' : 'BANK_TRANSFER'
          const userNoteSuffix = row.note && row.note.trim()
            ? `${row.note.trim()}${row.rawDescription ? `\n(${row.rawDescription})` : ''}`
            : row.rawDescription

          const splitIncomeBig = row.splitIncomeAmount ? parseBigIntRial(row.splitIncomeAmount) : 0n
          if (splitIncomeBig > amountBig) {
            throw new AppError('INVALID_SPLIT_AMOUNT', `مبلغ سهم درآمد در ردیف ${row.rowNumber || ''} نمی‌تواند بیشتر از کل واریزی باشد.`, 400)
          }

          const isPureMisc = Boolean(row.isMiscIncome) || (splitIncomeBig > 0n && splitIncomeBig === amountBig)
          const isSplit = !isPureMisc && splitIncomeBig > 0n && Boolean(unit)

          if (isPureMisc) {
            const txNumber = await nextDocumentNumber(tx, 'INC', j.jy)
            const incTx = await tx.transaction.create({
              data: {
                buildingId: building.id,
                transactionNumber: txNumber,
                type: 'INCOME',
                sourceType: 'MISC_INCOME',
                direction: 'IN',
                status: 'POSTED',
                amount: amountBig,
                affectsAccountBalance: true,
                occurredAt,
                paidAt: occurredAt,
                postedAt: new Date(),
                fiscalPeriodId: period.id,
                accountId,
                categoryId: miscIncomeCategory.id,
                unitId: unit?.id || null,
                payerRole: unit ? partyType : null,
                paymentMethod: method,
                trackingNumber: row.trackingCode || row.depositOrderNo || null,
                title: row.splitIncomeTitle?.trim()
                  || (row.senderName ? `درآمد واریزی بانکی - ${row.senderName}` : (unit ? `درآمد واریزی واحد ${unit.unitNumber}` : `درآمد واریزی بانکی (${period.title})`)),
                description: userNoteSuffix
              }
            })
            transactionId = incTx.id
            incomesCreated += 1
          } else if (unit) {
            const unitAmountBig = isSplit ? (amountBig - splitIncomeBig) : amountBig
            const payTxNumber = await nextDocumentNumber(tx, 'PAY', j.jy)

            const paymentTx = await tx.transaction.create({
              data: {
                buildingId: building.id,
                transactionNumber: payTxNumber,
                type: 'INCOME',
                sourceType: 'UNIT_PAYMENT',
                direction: 'IN',
                status: 'POSTED',
                amount: unitAmountBig,
                affectsAccountBalance: true,
                occurredAt,
                paidAt: occurredAt,
                postedAt: new Date(),
                fiscalPeriodId: period.id,
                accountId,
                categoryId: chargeCategory.id,
                unitId: unit.id,
                payerRole: partyType,
                paymentMethod: method,
                trackingNumber: row.trackingCode || row.depositOrderNo || null,
                title: `واریز بانکی واحد ${unit.unitNumber} (${period.title})`,
                description: userNoteSuffix
              }
            })

            const fifo = await computeFifoAllocations(unit.id, unitAmountBig, partyType, tx)
            if (fifo.allocations.length > 0) {
              await paymentService._applyAllocationsInTx(
                tx,
                paymentTx,
                fifo.allocations.map((a) => ({
                  unitChargeId: a.unitChargeId,
                  allocatedAmount: a.allocatedAmount
                }))
              )
            }

            transactionId = paymentTx.id
            paymentsCreated += 1

            if (isSplit) {
              const incTxNumber = await nextDocumentNumber(tx, 'INC', j.jy)
              await tx.transaction.create({
                data: {
                  buildingId: building.id,
                  transactionNumber: incTxNumber,
                  type: 'INCOME',
                  sourceType: 'MISC_INCOME',
                  direction: 'IN',
                  status: 'POSTED',
                  amount: splitIncomeBig,
                  affectsAccountBalance: true,
                  occurredAt,
                  paidAt: occurredAt,
                  postedAt: new Date(),
                  fiscalPeriodId: period.id,
                  accountId,
                  categoryId: miscIncomeCategory.id,
                  unitId: unit.id,
                  payerRole: partyType,
                  paymentMethod: method,
                  trackingNumber: row.trackingCode || row.depositOrderNo || null,
                  title: row.splitIncomeTitle?.trim() || `سهم درآمد واریزی واحد ${unit.unitNumber} (${period.title})`,
                  description: userNoteSuffix
                }
              })
              incomesCreated += 1
            }
          }
        }

        await tx.bankStatementEntry.create({
          data: {
            fingerprint: row.fingerprint,
            statementAccount: row.statementAccount || null,
            rowNumber: row.rowNumber ?? null,
            transferKind: row.transferKind || 'OTHER',
            amount: amountBig,
            occurredAt,
            transactionTimeText: row.transactionTimeText || null,
            sourceCard: row.sourceCard || null,
            destinationCard: row.destinationCard || null,
            sourceAccount: row.sourceAccount || null,
            destinationAccount: row.destinationAccount || null,
            sourceIban: row.sourceIban || null,
            trackingCode: row.trackingCode || null,
            depositOrderNo: row.depositOrderNo || null,
            senderName: row.senderName || null,
            rawDescription: row.rawDescription || '',
            unitId: unit?.id || null,
            partyType: unit ? partyType : null,
            transactionId
          }
        })
        savedCount += 1
      }

      await writeAuditLog(tx, {
        entityType: 'BankStatementEntry',
        entityId: building.id,
        action: 'IMPORT',
        summary: `تأیید صورت‌حساب بانکی: ${savedCount} ردیف جدید، ${skippedCount} تکراری، ${cardsAdded} کارت جدید، ${paymentsCreated} واریزی، ${incomesCreated} درآمد`
      })

      return { savedCount, skippedCount, cardsAdded, paymentsCreated, incomesCreated }
    }, { timeout: 30000 })
  }
}
