import fs from 'node:fs'
import path from 'node:path'
import { describe, it, expect } from 'vitest'
import { parsePersonsFromExcelBuffer } from '../../server/services/person-import.service.js'

describe('person Excel import parser', () => {
  it('extracts deduplicated owners & residents with exact unit/role links from real Excel', async () => {
    const filePath = path.resolve(process.cwd(), 'docs/report_6b276b261b8aa.xlsx')
    if (!fs.existsSync(filePath)) return

    const buffer = fs.readFileSync(filePath)
    const parsed = await parsePersonsFromExcelBuffer(buffer, 'report_6b276b261b8aa.xlsx')

    expect(parsed.totalUnitsInFile).toBe(72)
    expect(parsed.totalPersons).toBeGreaterThan(72)
    expect(parsed.totalPersons).toBeLessThan(144)

    // واحد ۲: یک نفر هم مالک هم ساکن است
    const u2Person = parsed.rows.find((p) => p.phone === '09191986100')
    expect(u2Person).toBeTruthy()
    expect(u2Person.links.map((l) => `${l.unitNumber}:${l.role}`).sort()).toEqual(['2:OWNER', '2:RESIDENT'])

    // واحد ۲۶: ادغام «رضا سلمانیان» و «سلمانیان» به یک نفر با نام کامل‌تر
    const u26Matches = parsed.rows.filter((p) => p.phone === '09192945709')
    expect(u26Matches).toHaveLength(1)
    expect(u26Matches[0].fullName).toBe('رضا سلمانیان')
    expect(u26Matches[0].links.map((l) => l.role).sort()).toEqual(['OWNER', 'RESIDENT'])

    // واحد ۳۵: شماره مشترک با دو نام کاملاً متفاوت -> هر دو جداگانه + هشدار
    const u35Matches = parsed.rows.filter((p) => p.phone === '09928578677')
    expect(u35Matches).toHaveLength(2)
    expect(u35Matches[0].warnings.length).toBeGreaterThan(0)
    expect(u35Matches[1].warnings.length).toBeGreaterThan(0)

    // واحد ۵: مالک و ساکن متفاوت
    const u5Owner = parsed.rows.find((p) => p.phone === '09126344184')
    const u5Resident = parsed.rows.find((p) => p.phone === '09102353374')
    expect(u5Owner?.links).toEqual([{ unitNumber: '5', role: 'OWNER', roleLabel: 'مالک' }])
    expect(u5Resident?.links).toEqual([{ unitNumber: '5', role: 'RESIDENT', roleLabel: 'ساکن' }])
  })
})
