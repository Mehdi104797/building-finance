// توابع خالص و ایمن برای محاسبات مالی با BigInt (واحد پایه: ریال)
// هیچ محاسبه پولی در این فایل از Float استفاده نمی‌کند.

const PERSIAN_DIGITS = ['۰', '۱', '۲', '۳', '۴', '۵', '۶', '۷', '۸', '۹']
const ARABIC_TO_LATIN_MAP = {
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4',
  '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4',
  '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9'
}

export function normalizeDigitsToLatin(input) {
  return String(input ?? '').replace(/[۰-۹٠-٩]/g, (d) => ARABIC_TO_LATIN_MAP[d] ?? d)
}

export function toPersianDigits(input) {
  return String(input ?? '').replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)])
}

/**
 * تبدیل ورودی (BigInt | string | integer number) به BigInt ریال.
 * رشته‌های با جداکننده هزارگان یا ارقام فارسی پشتیبانی می‌شوند.
 */
export function parseBigIntRial(value) {
  if (typeof value === 'bigint') return value
  if (value === null || value === undefined || value === '') {
    throw new Error('مبلغ نمی‌تواند خالی باشد.')
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || !Number.isInteger(value)) {
      throw new Error('مبلغ باید عدد صحیح باشد (از عدد اعشاری استفاده نکنید).')
    }
    return BigInt(value)
  }
  const normalized = normalizeDigitsToLatin(value).replace(/[,٬\s_]/g, '')
  if (!/^-?\d+$/.test(normalized)) {
    throw new Error('فرمت مبلغ نامعتبر است؛ فقط ارقام صحیح مجاز هستند.')
  }
  return BigInt(normalized)
}

/**
 * تبدیل مبلغ تومان صحیح (ورودی کاربر) به ریال BigInt
 */
export function tomanToRial(tomanValue) {
  return parseBigIntRial(tomanValue) * 10n
}

/**
 * تبدیل ریال BigInt به تومان با تقسیم صحیح (بدون float)
 */
export function rialToTomanInteger(rialValue) {
  const rial = parseBigIntRial(rialValue)
  return rial / 10n
}

/**
 * افزودن جداکننده هزارگان به رشته عددی BigInt (بدون عبور از Number/Float)
 */
export function addThousandsSeparator(value, separator = ',') {
  const big = parseBigIntRial(value)
  const negative = big < 0n
  const digits = (negative ? -big : big).toString()
  const grouped = digits.replace(/\B(?=(\d{3})+(?!\d))/g, separator)
  return negative ? `-${grouped}` : grouped
}

/**
 * قالب‌بندی نمایش مبلغ برای رابط کاربری و گزارش‌ها
 * @param {bigint|string|number} rialValue مبلغ بر حسب ریال
 * @param {object} options
 * @param {'TOMAN'|'RIAL'} [options.currency='TOMAN'] واحد نمایش
 * @param {boolean} [options.withUnit=true] افزودن برچسب «تومان» یا «ریال»
 * @param {boolean} [options.persianDigits=true] تبدیل به ارقام فارسی
 */
export function formatMoney(rialValue, options = {}) {
  const {
    currency = 'TOMAN',
    withUnit = true,
    persianDigits = true
  } = options

  if (rialValue === null || rialValue === undefined || rialValue === '') {
    return '-'
  }

  const rial = parseBigIntRial(rialValue)
  const negative = rial < 0n
  const absRial = negative ? -rial : rial

  let displayStr = ''
  if (currency === 'TOMAN') {
    const tomans = absRial / 10n
    const remRial = absRial % 10n
    displayStr = addThousandsSeparator(tomans, ',')
    if (remRial !== 0n) {
      displayStr = `${displayStr} تومان و ${remRial.toString()} ریال`
      return persianDigits ? toPersianDigits(negative ? `-${displayStr}` : displayStr) : (negative ? `-${displayStr}` : displayStr)
    }
  } else {
    displayStr = addThousandsSeparator(absRial, ',')
  }

  if (negative) displayStr = `-${displayStr}`
  if (withUnit) {
    displayStr += currency === 'TOMAN' ? ' تومان' : ' ریال'
  }
  return persianDigits ? toPersianDigits(displayStr) : displayStr
}

/**
 * تبدیل عدد صحیح مثبت یا صفر (BigInt) به حروف فارسی
 */
const ONES = ['', 'یک', 'دو', 'سه', 'چهار', 'پنج', 'شش', 'هفت', 'هشت', 'نه']
const TEENS = ['ده', 'یازده', 'دوازده', 'سیزده', 'چهارده', 'پانزده', 'شانزده', 'هفده', 'هجده', 'نوزده']
const TENS = ['', '', 'بیست', 'سی', 'چهل', 'پنجاه', 'شصت', 'هفتاد', 'هشتاد', 'نود']
const HUNDREDS = ['', 'یکصد', 'دویست', 'سیصد', 'چهارصد', 'پانصد', 'ششصد', 'هفتصد', 'هشتصد', 'نهصد']
const SCALES = ['', 'هزار', 'میلیون', 'میلیارد', 'تریلیون', 'کوادریلیون']

function threeDigitToWords(num) {
  const parts = []
  const h = Math.floor(num / 100)
  const rest = num % 100
  if (h > 0) parts.push(HUNDREDS[h])
  if (rest >= 10 && rest < 20) {
    parts.push(TEENS[rest - 10])
  } else {
    const t = Math.floor(rest / 10)
    const o = rest % 10
    if (t > 0) parts.push(TENS[t])
    if (o > 0) parts.push(ONES[o])
  }
  return parts.join(' و ')
}

export function numberToPersianWords(value) {
  let num = parseBigIntRial(value)
  if (num === 0n) return 'صفر'
  const isNegative = num < 0n
  if (isNegative) num = -num

  const chunks = []
  let scaleIndex = 0
  while (num > 0n) {
    const chunk = Number(num % 1000n)
    if (chunk > 0) {
      const words = threeDigitToWords(chunk)
      const scale = SCALES[scaleIndex] || ''
      chunks.unshift(scale ? `${words} ${scale}` : words)
    }
    num = num / 1000n
    scaleIndex += 1
  }

  const result = chunks.join(' و ')
  return isNegative ? `منفی ${result}` : result
}

export function amountToPersianWords(rialValue, currency = 'RIAL') {
  const rial = parseBigIntRial(rialValue)
  if (currency === 'TOMAN') {
    const tomans = rial / 10n
    const rem = rial % 10n
    if (rem === 0n) {
      return `${numberToPersianWords(tomans)} تومان`
    }
    return `${numberToPersianWords(tomans)} تومان و ${numberToPersianWords(rem)} ریال`
  }
  return `${numberToPersianWords(rial)} ریال`
}
