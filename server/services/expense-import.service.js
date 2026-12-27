import ExcelJS from 'exceljs'
import prisma from '../utils/prisma.js'
import { computeSha256 } from '../utils/storage.js'
import { getPrimaryBuildingOrThrow, resolveOpenPeriodForDate } from './context.service.js'
import { normalizePersianText } from './unit-import.service.js'
import { nextDocumentNumber } from '../utils/sequence.js'
import { writeAuditLog } from '../utils/audit.js'
import { AppError } from '../utils/errors.js'
import { normalizeDigitsToLatin, parseBigIntRial } from '#shared/utils/money.js'
import { jalaliToUtcDate, toJalaliParts } from '#shared/utils/jalali.js'
import { detectBankNameByCard } from '#shared/utils/bank-card.js'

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

function parseTransactionDateTime(text) {
  const clean = normalizeDigitsToLatin(String(text ?? '')).replace(/\s+/g, ' ').trim()
  const dateMatch = clean.match(/(\d{4}\/\d{1,2}\/\d{1,2})/)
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
    occurredAt
  }
}

/**
 * استخراج اطلاعات هوشمند از توضیح ردیف‌های «برداشت» صورت‌حساب بانک مهر ایران
 */
export function parseWithdrawalDescription(rawDesc, statementAccount = '') {
  const clean = normalizeDigitsToLatin(normalizePersianText(rawDesc))

  const result = {
    transferKind: 'OTHER',
    transferKindLabel: 'سایر برداشت‌ها',
    sourceCard: null,
    destinationCard: null,
    destinationAccount: null,
    trackingCode: null,
    billId: null,
    payId: null,
    suggestedTitle: '',
    suggestedCategoryCode: 'EXP_OTHER',
    suggestedCounterparty: '',
    suggestedPaymentMethod: 'BANK_TRANSFER'
  }

  // ۱. کارت به کارت (با یا بدون شماره حساب مقصد)
  const c2cMatch = clean.match(/از\s*(\d{16})\s*به\s*(?:کارت\s*)?(\d{16})(?:\s*به\s*(\d{12,24}))?/)
  if (c2cMatch) {
    result.transferKind = 'CARD_TO_CARD'
    result.transferKindLabel = 'کارت به کارت'
    result.sourceCard = c2cMatch[1]
    result.destinationCard = c2cMatch[2]
    if (c2cMatch[3]) result.destinationAccount = c2cMatch[3]
    const trackMatch = clean.match(/کد\s*رهگ[یي]ر[یي]\s*:?\s*(\d+)/i)
    if (trackMatch) result.trackingCode = trackMatch[1]
    const bankName = detectBankNameByCard(result.destinationCard)
    result.suggestedTitle = bankName ? `پرداخت کارت به کارت (${bankName})` : 'پرداخت کارت به کارت'
    result.suggestedPaymentMethod = 'CARD_TO_CARD'
    return result
  }

  // ۲. کارمزد همراه بانک
  if (clean.includes('کارمزد')) {
    result.transferKind = 'BANK_FEE'
    result.transferKindLabel = 'کارمزد بانکی'
    result.suggestedTitle = 'کارمزد همراه بانک'
    result.suggestedCategoryCode = 'EXP_OFFICE'
    result.suggestedCounterparty = 'بانک قرض‌الحسنه مهر ایران'
    const refMatch = clean.match(/ش\s*م\s*(\d+)/i)
    if (refMatch) result.trackingCode = refMatch[1]
    return result
  }

  // ۳. پرداخت قبوض (برق، آب، گاز، تلفن)
  if (clean.includes('پرداخت قبوض') || clean.includes('قبض')) {
    result.transferKind = 'BILL_PAYMENT'
    result.transferKindLabel = 'پرداخت قبض'

    const billMatch = clean.match(/ش\s*ق\s*(\d+)/i)
    const payMatch = clean.match(/ش\s*پ\s*(\d+)/i)
    const refMatch = clean.match(/ش\s*م\s*(\d+)/i)
    if (billMatch) result.billId = billMatch[1]
    if (payMatch) result.payId = payMatch[1]
    if (refMatch) result.trackingCode = refMatch[1]
    else if (payMatch) result.trackingCode = payMatch[1]

    if (clean.includes('برق')) {
      result.suggestedTitle = 'پرداخت قبض برق'
      result.suggestedCategoryCode = 'EXP_ELECTRICITY'
      result.suggestedCounterparty = 'اداره برق'
    } else if (clean.includes('آب')) {
      result.suggestedTitle = 'پرداخت قبض آب'
      result.suggestedCategoryCode = 'EXP_WATER'
      result.suggestedCounterparty = 'اداره آب و فاضلاب'
    } else if (clean.includes('گاز')) {
      result.suggestedTitle = 'پرداخت قبض گاز'
      result.suggestedCategoryCode = 'EXP_GAS'
      result.suggestedCounterparty = 'اداره گاز'
    } else {
      result.suggestedTitle = 'پرداخت قبض'
      result.suggestedCategoryCode = 'EXP_OTHER'
    }
    return result
  }

  // ۴. خرید اینترنتی کالا و خدمات
  if (clean.includes('خرید') || clean.includes('خريد')) {
    result.transferKind = 'ONLINE_PURCHASE'
    result.transferKindLabel = 'خرید اینترنتی'
    const cardMatch = clean.match(/از\s*ک\s*(\d{16})/)
    if (cardMatch) result.sourceCard = cardMatch[1]
    const refMatch = clean.match(/ش\s*م\s*(\d+)/i)
    if (refMatch) result.trackingCode = refMatch[1]
    result.suggestedTitle = 'خرید کالا و خدمات اینترنتی'
    result.suggestedCategoryCode = 'EXP_EQUIPMENT'
    return result
  }

  // سایر برداشت‌ها
  const genericRef = clean.match(/(?:کد\s*رهگ[یي]ر[یي]|ش\s*م)\s*:?\s*(\d+)/i)
  if (genericRef) result.trackingCode = genericRef[1]
  if (statementAccount) result.sourceCard = null
  return result
}

export function computeWithdrawalFingerprint({ statementAccount, occurredAtText, amount, trackingCode, destinationCard, billId }) {
  const payload = [
    'WITHDRAWAL',
    statementAccount || '',
    normalizeDigitsToLatin(occurredAtText || '').replace(/\s+/g, ' ').trim(),
    String(amount),
    trackingCode || '',
    destinationCard || '',
    billId || ''
  ].join('|')
  return computeSha256(Buffer.from(payload, 'utf8'))
}

/**
 * تجزیه خالص فایل Excel صورت‌حساب بانکی و استخراج فقط ردیف‌های «برداشت»
 */
export async function parseWithdrawalsFromExcelBuffer(buffer, fileName = 'statement.xlsx') {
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
      if (!dateRangeText && txt.includes('از تاریخ')) dateRangeText = txt
    }
  }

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
  const withdrawals = []
  let depositsSkipped = 0

  for (let r = (headerRowIdx || 6) + 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r)
    const seqRaw = normalizeDigitsToLatin(cellToString(row.getCell(cols.seq).value).trim())
    if (!/^\d+$/.test(seqRaw)) continue
    if (seenSeq.has(seqRaw)) continue
    seenSeq.add(seqRaw)

    const rawDesc = cellToString(row.getCell(cols.desc).value).replace(/\s+/g, ' ').trim()
    const amountRaw = cellToString(row.getCell(cols.amount).value).trim()
    const typeRaw = normalizePersianText(cellToString(row.getCell(cols.type).value))
    const timeRaw = cellToString(row.getCell(cols.time).value).trim()

    if (!rawDesc && !amountRaw) continue

    if (!typeRaw.includes('برداشت')) {
      depositsSkipped += 1
      continue
    }

    let amountBig = 0n
    try {
      amountBig = parseBigIntRial(amountRaw)
      if (amountBig < 0n) amountBig = -amountBig
    } catch {
      continue
    }
    if (amountBig <= 0n) continue

    const parsedDesc = parseWithdrawalDescription(rawDesc, statementAccount)
    const dt = parseTransactionDateTime(timeRaw)
    const fingerprint = computeWithdrawalFingerprint({
      statementAccount,
      occurredAtText: dt.transactionTimeText,
      amount: amountBig,
      trackingCode: parsedDesc.trackingCode,
      destinationCard: parsedDesc.destinationCard,
      billId: parsedDesc.billId
    })

    withdrawals.push({
      rowNumber: Number(seqRaw),
      amount: amountBig.toString(),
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
    statementAccount,
    dateRangeText,
    totalWithdrawals: withdrawals.length,
    depositsSkipped,
    rows: withdrawals
  }
}

export const expenseImportService = {
  async previewExcel(buffer, fileName = 'statement.xlsx') {
    const parsed = await parseWithdrawalsFromExcelBuffer(buffer, fileName)
    const building = await getPrimaryBuildingOrThrow()

    const fingerprints = parsed.rows.map((r) => r.fingerprint)
    const [savedEntries, categories, payees] = await Promise.all([
      prisma.bankStatementEntry.findMany({
        where: { fingerprint: { in: fingerprints } },
        select: { fingerprint: true, transactionId: true }
      }),
      prisma.financialCategory.findMany({
        where: { buildingId: building.id, type: 'EXPENSE', deletedAt: null },
        orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }]
      }),
      prisma.expensePayee.findMany({
        where: { buildingId: building.id, deletedAt: null }
      })
    ])

    const savedSet = new Set(savedEntries.map((e) => e.fingerprint))
    const catByCode = new Map(categories.filter((c) => c.code).map((c) => [c.code, c.id]))
    const fallbackCatId = catByCode.get('EXP_OTHER') || categories[0]?.id || ''
    const payeeByCard = new Map()
    const payeeByAccount = new Map()
    for (const p of payees) {
      if (p.cardNumber) payeeByCard.set(p.cardNumber, p)
      if (p.accountNumber) payeeByAccount.set(p.accountNumber, p)
    }

    const rows = parsed.rows.map((r) => {
      const alreadySaved = savedSet.has(r.fingerprint)
      const matchedPayee = (r.destinationCard && payeeByCard.get(r.destinationCard))
        || (r.destinationAccount && payeeByAccount.get(r.destinationAccount))
        || null
      return {
        ...r,
        alreadySaved,
        title: r.suggestedTitle || matchedPayee?.roleTitle || '',
        categoryId: matchedPayee?.defaultCategoryId || catByCode.get(r.suggestedCategoryCode) || fallbackCatId,
        counterpartyName: matchedPayee?.name || r.suggestedCounterparty || '',
        expensePayeeId: matchedPayee?.id || null,
        matchedPayeeName: matchedPayee?.name || '',
        savePayeeCard: false,
        paymentMethod: r.suggestedPaymentMethod || 'BANK_TRANSFER',
        note: '',
        selected: !alreadySaved
      }
    })

    return {
      ...parsed,
      summary: {
        totalWithdrawals: rows.length,
        alreadySavedCount: rows.filter((r) => r.alreadySaved).length,
        newWithdrawalsCount: rows.filter((r) => !r.alreadySaved).length
      },
      rows
    }
  },

  async commitRows({ accountId, rows }) {
    return prisma.$transaction(async (tx) => {
      const building = await getPrimaryBuildingOrThrow(tx)
      const account = await tx.financialAccount.findFirst({
        where: { id: accountId, buildingId: building.id, deletedAt: null }
      })
      if (!account) throw new AppError('ACCOUNT_NOT_FOUND', 'حساب پرداخت‌کننده یافت نشد.', 404)

      let createdCount = 0
      let skippedCount = 0

      for (const row of rows) {
        const dup = await tx.bankStatementEntry.findUnique({
          where: { fingerprint: row.fingerprint }
        })
        if (dup) {
          skippedCount += 1
          continue
        }

        const amountBig = parseBigIntRial(row.amount)
        const occurredAt = row.occurredAt ? new Date(row.occurredAt) : new Date()
        const period = await resolveOpenPeriodForDate(building.id, occurredAt, null, tx)
        const j = toJalaliParts(occurredAt)
        const txNumber = await nextDocumentNumber(tx, 'EXP', j.jy)

        const descriptionParts = []
        if (row.note?.trim()) descriptionParts.push(row.note.trim())
        if (row.destinationCard) descriptionParts.push(`کارت مقصد: ${row.destinationCard}`)
        if (row.destinationAccount) descriptionParts.push(`حساب مقصد: ${row.destinationAccount}`)
        if (row.billId) descriptionParts.push(`شناسه قبض: ${row.billId}`)
        if (row.payId) descriptionParts.push(`شناسه پرداخت: ${row.payId}`)
        if (row.rawDescription) descriptionParts.push(`شرح بانک: ${row.rawDescription}`)

        let finalPayeeId = row.expensePayeeId || null
        if (!finalPayeeId && row.savePayeeCard && (row.destinationCard || row.destinationAccount)) {
          const existingPayee = await tx.expensePayee.findFirst({
            where: {
              buildingId: building.id,
              deletedAt: null,
              OR: [
                ...(row.destinationCard ? [{ cardNumber: row.destinationCard }] : []),
                ...(row.destinationAccount ? [{ accountNumber: row.destinationAccount }] : [])
              ]
            }
          })
          if (existingPayee) {
            finalPayeeId = existingPayee.id
          } else {
            const newPayee = await tx.expensePayee.create({
              data: {
                buildingId: building.id,
                name: row.counterpartyName?.trim() || row.title.trim(),
                roleTitle: row.title.trim(),
                defaultCategoryId: row.categoryId || null,
                cardNumber: row.destinationCard || null,
                accountNumber: row.destinationAccount || null,
                description: 'ثبت‌شده از اکسل صورت‌حساب بانک'
              }
            })
            finalPayeeId = newPayee.id
          }
        }

        const expenseTx = await tx.transaction.create({
          data: {
            buildingId: building.id,
            transactionNumber: txNumber,
            type: 'EXPENSE',
            sourceType: 'BUILDING_EXPENSE',
            direction: 'OUT',
            status: 'POSTED',
            amount: amountBig,
            affectsAccountBalance: true,
            occurredAt,
            paidAt: occurredAt,
            postedAt: new Date(),
            fiscalPeriodId: period.id,
            accountId: account.id,
            categoryId: row.categoryId,
            expensePayeeId: finalPayeeId,
            counterpartyName: row.counterpartyName?.trim() || null,
            paymentMethod: row.paymentMethod || 'BANK_TRANSFER',
            trackingNumber: row.trackingCode || null,
            title: row.title.trim(),
            description: descriptionParts.join(' | ') || null
          }
        })

        await tx.bankStatementEntry.create({
          data: {
            fingerprint: row.fingerprint,
            statementAccount: row.statementAccount || null,
            rowNumber: row.rowNumber ?? null,
            transferKind: `EXPENSE_${row.transferKind || 'OTHER'}`,
            amount: amountBig,
            occurredAt,
            transactionTimeText: row.transactionTimeText || null,
            sourceCard: row.sourceCard || null,
            destinationCard: row.destinationCard || null,
            destinationAccount: row.destinationAccount || null,
            trackingCode: row.trackingCode || null,
            rawDescription: row.rawDescription || '',
            transactionId: expenseTx.id
          }
        })

        createdCount += 1
      }

      await writeAuditLog(tx, {
        entityType: 'Transaction',
        entityId: building.id,
        action: 'IMPORT',
        summary: `ورود هزینه‌ها از اکسل صورت‌حساب بانکی: ${createdCount} هزینه جدید، ${skippedCount} تکراری`
      })

      return { createdCount, skippedCount }
    }, { timeout: 30000 })
  }
}
