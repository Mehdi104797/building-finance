import jalaali from 'jalaali-js'
import { PERSIAN_MONTHS } from '../constants/index.js'
import { normalizeDigitsToLatin, toPersianDigits } from './money.js'

function pad2(n) {
  return String(n).padStart(2, '0')
}

/**
 * تبدیل Date یا رشته ISO میلادی به شیء تاریخ شمسی { jy, jm, jd }
 * با استفاده از UTC برای جلوگیری از جابه‌جایی روز در مرز timezone.
 */
export function toJalaliParts(dateInput) {
  if (!dateInput) return null
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput)
  if (Number.isNaN(date.getTime())) return null
  return jalaali.toJalaali(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate())
}

/**
 * تبدیل تاریخ شمسی (1405/01/15 یا { jy, jm, jd }) به Date میلادی در ساعت 00:00:00 UTC
 */
export function jalaliToUtcDate(input) {
  let jy, jm, jd
  if (typeof input === 'string') {
    const normalized = normalizeDigitsToLatin(input).trim()
    const match = normalized.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/)
    if (!match) throw new Error('فرمت تاریخ شمسی نامعتبر است (مثال صحیح: 1405/01/15).')
    jy = Number(match[1])
    jm = Number(match[2])
    jd = Number(match[3])
  } else if (input && typeof input === 'object') {
    jy = Number(input.jy)
    jm = Number(input.jm)
    jd = Number(input.jd)
  } else {
    throw new Error('مقدار تاریخ شمسی نامعتبر است.')
  }

  if (!jalaali.isValidJalaaliDate(jy, jm, jd)) {
    throw new Error(`تاریخ شمسی نامعتبر است: ${jy}/${pad2(jm)}/${pad2(jd)}`)
  }

  const g = jalaali.toGregorian(jy, jm, jd)
  return new Date(Date.UTC(g.gy, g.gm - 1, g.gd))
}

/**
 * دریافت تاریخ امروز در منطقه زمانی تهران به صورت UTC Date بدون ساعت (مناسب ستون DATE)
 */
export function todayUtcDateInTehran() {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  })
  const iso = formatter.format(new Date()) // YYYY-MM-DD
  const [y, m, d] = iso.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

/**
 * قالب‌بندی تاریخ میلادی به رشته شمسی YYYY/MM/DD
 */
export function formatJalali(dateInput, options = {}) {
  const { persianDigits = true, longMonth = false } = options
  const parts = toJalaliParts(dateInput)
  if (!parts) return '-'
  const str = longMonth
    ? `${parts.jd} ${PERSIAN_MONTHS[parts.jm - 1]} ${parts.jy}`
    : `${parts.jy}/${pad2(parts.jm)}/${pad2(parts.jd)}`
  return persianDigits ? toPersianDigits(str) : str
}

/**
 * قالب‌بندی تاریخ و زمان میلادی به شمسی (در منطقه زمانی تهران)
 */
export function formatJalaliDateTime(dateInput, options = {}) {
  const { persianDigits = true } = options
  if (!dateInput) return '-'
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput)
  if (Number.isNaN(date.getTime())) return '-'

  const timeParts = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Tehran',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  }).format(date)

  const dateIso = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Tehran',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date)
  const [gy, gm, gd] = dateIso.split('-').map(Number)
  const j = jalaali.toJalaali(gy, gm, gd)
  const out = `${j.jy}/${pad2(j.jm)}/${pad2(j.jd)} - ${timeParts}`
  return persianDigits ? toPersianDigits(out) : out
}

/**
 * محاسبه محدوده میلادی دقیق اول و آخر یک ماه شمسی
 */
export function getJalaliMonthRangeUtc(jy, jm) {
  if (jm < 1 || jm > 12) throw new Error('شماره ماه شمسی باید بین ۱ تا ۱۲ باشد.')
  const days = jalaali.jalaaliMonthLength(jy, jm)
  const startG = jalaali.toGregorian(jy, jm, 1)
  const endG = jalaali.toGregorian(jy, jm, days)
  return {
    days,
    startDate: new Date(Date.UTC(startG.gy, startG.gm - 1, startG.gd)),
    endDate: new Date(Date.UTC(endG.gy, endG.gm - 1, endG.gd)),
    title: `${PERSIAN_MONTHS[jm - 1]} ${toPersianDigits(jy)}`
  }
}

/**
 * تبدیل Date به رشته ISO YYYY-MM-DD (UTC)
 */
export function toIsoDate(dateInput) {
  if (!dateInput) return ''
  const date = dateInput instanceof Date ? dateInput : new Date(dateInput)
  if (Number.isNaN(date.getTime())) return ''
  return `${date.getUTCFullYear()}-${pad2(date.getUTCMonth() + 1)}-${pad2(date.getUTCDate())}`
}

export function isLeapJalaliYear(jy) {
  return jalaali.isLeapJalaaliYear(jy)
}

export function jalaliMonthLength(jy, jm) {
  return jalaali.jalaaliMonthLength(jy, jm)
}
