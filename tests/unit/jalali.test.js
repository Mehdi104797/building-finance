import { describe, it, expect } from 'vitest'
import {
  toJalaliParts,
  jalaliToUtcDate,
  formatJalali,
  getJalaliMonthRangeUtc,
  isLeapJalaliYear,
  jalaliMonthLength
} from '../../shared/utils/jalali.js'

describe('jalali calendar utilities', () => {
  it('converts between Gregorian UTC Date and Jalali accurately', () => {
    const nowruz1405 = jalaliToUtcDate('1405/01/01')
    expect(nowruz1405.toISOString().slice(0, 10)).toBe('2026-03-21')
    expect(toJalaliParts(nowruz1405)).toEqual({ jy: 1405, jm: 1, jd: 1 })
    expect(formatJalali(nowruz1405)).toBe('۱۴۰۵/۰۱/۰۱')
    expect(formatJalali(nowruz1405, { longMonth: true })).toBe('۱ فروردین ۱۴۰۵')
  })

  it('handles Persian digits and rejects invalid Jalali dates', () => {
    const d = jalaliToUtcDate('۱۴۰۵/۰۲/۱۵')
    expect(toJalaliParts(d)).toEqual({ jy: 1405, jm: 2, jd: 15 })
    expect(() => jalaliToUtcDate('1405/12/30')).toThrow() // 1405 کبیسه نیست
    expect(() => jalaliToUtcDate('1405/13/01')).toThrow()
  })

  it('detects leap years and calculates month boundaries accurately', () => {
    expect(isLeapJalaliYear(1403)).toBe(true)
    expect(jalaliMonthLength(1403, 12)).toBe(30)
    expect(isLeapJalaliYear(1405)).toBe(false)
    expect(jalaliMonthLength(1405, 12)).toBe(29)

    const range = getJalaliMonthRangeUtc(1405, 1)
    expect(range.days).toBe(31)
    expect(range.startDate.toISOString().slice(0, 10)).toBe('2026-03-21')
    expect(range.endDate.toISOString().slice(0, 10)).toBe('2026-04-20')
  })
})
