import fs from 'node:fs/promises'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { parseDebtorsExcelBuffer } from '../../server/services/debt-import.service.js'

describe('Apartemana debtors Excel parser', () => {
  it('parses real debtors_6b30a051964e1.xlsx with exact Rial totals and detects discrepancies', async () => {
    const filePath = path.resolve(process.cwd(), 'docs/debtors_6b30a051964e1.xlsx')
    const buf = await fs.readFile(filePath)
    const parsed = await parseDebtorsExcelBuffer(buf, 'debtors_6b30a051964e1.xlsx')

    expect(parsed.summary.unitCount).toBe(49)
    expect(parsed.summary.itemCount).toBe(171)
    expect(parsed.summary.mismatchCount).toBe(2)
    // مبالغ فایل به تومان هستند و باید × ۱۰ به ریال ذخیره شوند
    expect(parsed.summary.totalDebt).toBe(812205000n)
    expect(parsed.summary.totalResidentDebt).toBe(459968000n)
    expect(parsed.summary.totalOwnerDebt).toBe(352237000n)

    const u54 = parsed.units.find((u) => u.unitNumber === '54')
    expect(u54).toBeTruthy()
    expect(u54.discrepancy).toBe(-1263000n)

    const u43 = parsed.units.find((u) => u.unitNumber === '43')
    expect(u43).toBeTruthy()
    expect(u43.discrepancy).toBe(100000n)
  })
})
