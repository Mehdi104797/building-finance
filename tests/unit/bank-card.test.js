import { describe, it, expect } from 'vitest'
import {
  normalizeCardNumber,
  formatCardNumber,
  detectBankNameByCard
} from '../../shared/utils/bank-card.js'

describe('bank card utilities', () => {
  it('normalizes Persian digits and formats 16-digit cards', () => {
    expect(normalizeCardNumber('۶۰۳۷-۹۹۷۵-۱۲۳۴-۵۶۷۸')).toBe('6037997512345678')
    expect(formatCardNumber('6037997512345678')).toBe('6037-9975-1234-5678')
  })

  it('detects common Iranian bank names from BIN prefix', () => {
    expect(detectBankNameByCard('6037991234567890')).toBe('بانک ملی ایران')
    expect(detectBankNameByCard('6104331234567890')).toBe('بانک ملت')
    expect(detectBankNameByCard('6037691234567890')).toBe('بانک صادرات ایران')
    expect(detectBankNameByCard('1234')).toBe('')
  })
})
