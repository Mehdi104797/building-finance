import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import {
  extractUnitNumber,
  normalizePhone,
  normalizePersianText,
  parseUnitsExcelBuffer
} from '../../server/services/unit-import.service.js'

describe('unit Excel import parser', () => {
  it('normalizes unit titles, Arabic letters, and Iranian phone numbers', () => {
    expect(extractUnitNumber('واحد 12')).toBe('12')
    expect(extractUnitNumber('واحد ۱۲')).toBe('12')
    expect(extractUnitNumber('Unit 301')).toBe('301')
    expect(normalizePersianText('ملي  علي  كريمي')).toBe('ملی علی کریمی')
    expect(normalizePhone('۰۹۱۲-۳۴۵-۶۷۸۹')).toBe('09123456789')
    expect(normalizePhone('+989123456789')).toBe('09123456789')
  })

  it('parses the real report_6b276b261b8aa.xlsx file with exact counts and edge cases', async () => {
    const filePath = path.resolve(process.cwd(), 'docs/report_6b276b261b8aa.xlsx')
    if (!fs.existsSync(filePath)) return

    const buffer = fs.readFileSync(filePath)
    const parsed = await parseUnitsExcelBuffer(buffer, 'report_6b276b261b8aa.xlsx')

    expect(parsed.sheetName).toBe('گزارش واحدها')
    expect(parsed.totalRows).toBe(72)
    expect(parsed.allAreasAreOne).toBe(true)
    expect(parsed.hasExplicitFloors).toBe(false)

    // واحد ۵۱ دارای ۲ پارکینگ است
    const u51 = parsed.rows.find((r) => r.unitNumber === '51')
    expect(u51?.parkingCount).toBe(2)

    // واحدهای خالی: ۷، ۴۲، ۴۳، ۵۰
    const vacantNumbers = parsed.rows.filter((r) => r.status === 'VACANT').map((r) => r.unitNumber)
    expect(vacantNumbers).toEqual(['7', '42', '43', '50'])

    // واحد ۲: مالک و ساکن یک شخص هستند
    const u2 = parsed.rows.find((r) => r.unitNumber === '2')
    expect(u2?.samePersonOwnerAndResident).toBe(true)

    // واحد ۲۶: رضا سلمانیان و سلمانیان با موبایل یکسان باید به نام کامل‌تر ادغام شوند
    const u26 = parsed.rows.find((r) => r.unitNumber === '26')
    expect(u26?.samePersonOwnerAndResident).toBe(true)
    expect(u26?.ownerName).toBe('رضا سلمانیان')

    // واحد ۳۵: باباییان و محمد حسینی با موبایل یکسان اما نام متفاوت -> جداگانه + هشدار
    const u35 = parsed.rows.find((r) => r.unitNumber === '35')
    expect(u35?.samePersonOwnerAndResident).toBe(false)
    expect(u35?.warnings.length).toBeGreaterThan(0)
  })
})
