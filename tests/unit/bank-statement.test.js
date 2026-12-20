import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import {
  parseBankDescription,
  parseBankStatementExcelBuffer
} from '../../server/services/bank-statement.service.js'

describe('Bank Mehr Iran statement parser', () => {
  it('parses all 4 description patterns accurately', () => {
    const p1 = parseBankDescription('انتقال از 6037997558928405 به 6063731195861647 با کدرهگيري 531842')
    expect(p1.transferKind).toBe('CARD_TO_CARD')
    expect(p1.sourceCard).toBe('6037997558928405')
    expect(p1.destinationCard).toBe('6063731195861647')
    expect(p1.trackingCode).toBe('531842')

    const p2 = parseBankDescription('دستور پرداخت وارده 2548986شهرDRPA-1ش واريز2548986 ش فIR420610000004001003890980پ14050726061243384133گروه نرم افزاري مکعب هوشمند پويا')
    expect(p2.transferKind).toBe('PAYMENT_ORDER')
    expect(p2.sourceIban).toBe('IR420610000004001003890980')
    expect(p2.trackingCode).toBe('14050726061243384133')
    expect(p2.depositOrderNo).toBe('2548986')
    expect(p2.isSharedGateway).toBe(true)

    const p4 = parseBankDescription('انتقال وجه اينترنتي از سپرده 521070005194321001 به سپرده 521070017630921001')
    expect(p4.transferKind).toBe('ACCOUNT_TRANSFER')
    expect(p4.sourceAccount).toBe('521070005194321001')
    expect(p4.destinationAccount).toBe('521070017630921001')

    const p16 = parseBankDescription('انتقال وجه از6063731075451287 به کارت6063731195861647 به521070017630921001 کد رهگيري 472117')
    expect(p16.transferKind).toBe('CARD_TO_CARD')
    expect(p16.sourceCard).toBe('6063731075451287')
    expect(p16.destinationCard).toBe('6063731195861647')
    expect(p16.destinationAccount).toBe('521070017630921001')
    expect(p16.trackingCode).toBe('472117')
  })

  it('parses real Mehr Excel statement without duplicating merged 2-row blocks', async () => {
    const filePath = path.resolve(process.cwd(), 'docs/مهر .xlsx')
    if (!fs.existsSync(filePath)) return

    const buffer = fs.readFileSync(filePath)
    const parsed = await parseBankStatementExcelBuffer(buffer, 'مهر .xlsx')

    expect(parsed.statementAccount).toBe('521070017630921001')
    expect(parsed.totalDeposits).toBe(84)
    expect(parsed.withdrawalsSkipped).toBe(11)

    const r1 = parsed.rows.find((r) => r.rowNumber === 1)
    expect(r1.amount).toBe('7500000')
    expect(r1.sourceCard).toBe('6037997558928405')
    expect(r1.destinationCard).toBe('6063731195861647')
    expect(r1.trackingCode).toBe('531842')

    const r2 = parsed.rows.find((r) => r.rowNumber === 2)
    expect(r2.amount).toBe('6000000')
    expect(r2.sourceIban).toBe('IR420610000004001003890980')
    expect(r2.trackingCode).toBe('14050726061243384133')

    const r16 = parsed.rows.find((r) => r.rowNumber === 16)
    expect(r16.amount).toBe('6000000')
    expect(r16.sourceCard).toBe('6063731075451287')
    expect(r16.destinationCard).toBe('6063731195861647')
    expect(r16.destinationAccount).toBe('521070017630921001')
    expect(r16.trackingCode).toBe('472117')

    // تمام fingerprintها باید کاملاً یکتا باشند
    const uniqueFp = new Set(parsed.rows.map((r) => r.fingerprint))
    expect(uniqueFp.size).toBe(84)
  })
})
