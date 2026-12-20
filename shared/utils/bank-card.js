import { normalizeDigitsToLatin } from './money.js'

const BANK_BINS = {
  '603799': 'بانک ملی ایران',
  '589210': 'بانک سپه',
  '627648': 'بانک توسعه صادرات',
  '627961': 'بانک صنعت و معدن',
  '603770': 'بانک کشاورزی',
  '628023': 'بانک مسکن',
  '627760': 'پست بانک ایران',
  '502908': 'بانک توسعه تعاون',
  '627412': 'بانک اقتصاد نوین',
  '622106': 'بانک پارسیان',
  '502229': 'بانک پاسارگاد',
  '627488': 'بانک کارآفرین',
  '621986': 'بانک سامان',
  '639346': 'بانک سینا',
  '639607': 'بانک سرمایه',
  '502806': 'بانک شهر',
  '502938': 'بانک دی',
  '603769': 'بانک صادرات ایران',
  '610433': 'بانک ملت',
  '627353': 'بانک تجارت',
  '589463': 'بانک رفاه کارگران',
  '606373': 'بانک قرض‌الحسنه مهر ایران',
  '504172': 'بانک رسالت',
  '636214': 'بانک آینده',
  '505785': 'بانک ایران زمین',
  '505416': 'بانک گردشگری',
  '636795': 'بانک مرکزی',
  '627381': 'بانک سپه (انصار سابق)',
  '639599': 'بانک سپه (قوامین سابق)'
}

export function normalizeCardNumber(input) {
  return normalizeDigitsToLatin(String(input ?? '')).replace(/[^\d]/g, '')
}

export function formatCardNumber(input) {
  const digits = normalizeCardNumber(input)
  if (!digits) return ''
  return digits.replace(/(\d{4})(?=\d)/g, '$1-').slice(0, 19)
}

export function detectBankNameByCard(input) {
  const digits = normalizeCardNumber(input)
  if (digits.length < 6) return ''
  return BANK_BINS[digits.slice(0, 6)] || ''
}
