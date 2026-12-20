import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import {
  parseWithdrawalDescription,
  parseWithdrawalsFromExcelBuffer
} from '../../server/services/expense-import.service.js'

describe('Bank Mehr Iran withdrawal / expense parser', () => {
  it('parses all 4 withdrawal description patterns accurately', () => {
    const w5 = parseWithdrawalDescription('انتقال از 6063731195861647 به 5041721233353433 با کدرهگيري 019599')
    expect(w5.transferKind).toBe('CARD_TO_CARD')
    expect(w5.destinationCard).toBe('5041721233353433')
    expect(w5.trackingCode).toBe('019599')

    const w22 = parseWithdrawalDescription('انتقال وجه از6063731195861647 به کارت6063731276453611 به520370002016406001 کد رهگيري 985756')
    expect(w22.transferKind).toBe('CARD_TO_CARD')
    expect(w22.destinationCard).toBe('6063731276453611')
    expect(w22.destinationAccount).toBe('520370002016406001')
    expect(w22.trackingCode).toBe('985756')

    const w23 = parseWithdrawalDescription('برداشت از کارت جهت پرداخت قبوض برق ش ق 7776301504423 ش پ 7931550690 از اينترنت 00019001 بانک قرض الحسنه مهرايران از ش م 627910937729 ش پ 937729')
    expect(w23.transferKind).toBe('BILL_PAYMENT')
    expect(w23.suggestedCategoryCode).toBe('EXP_ELECTRICITY')
    expect(w23.billId).toBe('7776301504423')
    expect(w23.trackingCode).toBe('627910937729')

    const w34 = parseWithdrawalDescription('برداشت از کارت جهت پرداخت قبوض کارمزد دريافتي حسابت همراه بانک از اينترنت 00019001 بانک قرض الحسنه مهرايران از ش م 627706280652 ش پ 280652')
    expect(w34.transferKind).toBe('BANK_FEE')
    expect(w34.suggestedCategoryCode).toBe('EXP_OFFICE')

    const w7 = parseWithdrawalDescription('خريد کالا و خدمات از اينترنت 02092603 به پرداخت ملت از ک 6063731195861647 ش م 361957624806 ش پ 624806')
    expect(w7.transferKind).toBe('ONLINE_PURCHASE')
    expect(w7.trackingCode).toBe('361957624806')
  })

  it('extracts exactly 11 unique withdrawals from real Mehr Excel file', async () => {
    const filePath = path.resolve(process.cwd(), 'docs/مهر .xlsx')
    if (!fs.existsSync(filePath)) return

    const buffer = fs.readFileSync(filePath)
    const parsed = await parseWithdrawalsFromExcelBuffer(buffer, 'مهر .xlsx')

    expect(parsed.totalWithdrawals).toBe(11)
    expect(parsed.depositsSkipped).toBe(84)

    const r23 = parsed.rows.find((r) => r.rowNumber === 23)
    expect(r23.amount).toBe('79315000')
    expect(r23.suggestedCategoryCode).toBe('EXP_ELECTRICITY')

    const r34 = parsed.rows.find((r) => r.rowNumber === 34)
    expect(r34.amount).toBe('199000')
    expect(r34.suggestedCategoryCode).toBe('EXP_OFFICE')

    const uniqueFp = new Set(parsed.rows.map((r) => r.fingerprint))
    expect(uniqueFp.size).toBe(11)
  })
})
