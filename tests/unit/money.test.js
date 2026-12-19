import { describe, it, expect } from 'vitest'
import {
  parseBigIntRial,
  tomanToRial,
  rialToTomanInteger,
  formatMoney,
  amountToPersianWords,
  numberToPersianWords,
  addThousandsSeparator
} from '../../shared/utils/money.js'

describe('money utilities (BigInt Rial)', () => {
  it('parses Persian, Arabic, and grouped digit strings safely', () => {
    expect(parseBigIntRial('۱۵,۰۰۰,۰۰۰')).toBe(15000000n)
    expect(parseBigIntRial('12٬500٬000')).toBe(12500000n)
    expect(parseBigIntRial(250000)).toBe(250000n)
    expect(parseBigIntRial(9007199254740993n)).toBe(9007199254740993n)
  })

  it('rejects floats to prevent precision bugs', () => {
    expect(() => parseBigIntRial(1250.5)).toThrow()
    expect(() => parseBigIntRial('1250.5')).toThrow()
    expect(() => parseBigIntRial('')).toThrow()
  })

  it('converts between toman and rial using exact BigInt math', () => {
    expect(tomanToRial('1500000')).toBe(15000000n)
    expect(rialToTomanInteger(15000000n)).toBe(1500000n)
    expect(rialToTomanInteger(90071992547409930n)).toBe(9007199254740993n)
  })

  it('formats Rial and Toman properly with thousands separator', () => {
    expect(addThousandsSeparator(123456789012345n)).toBe('123,456,789,012,345')
    expect(formatMoney(15000000n, { currency: 'TOMAN' })).toBe('۱,۵۰۰,۰۰۰ تومان')
    expect(formatMoney(15000000n, { currency: 'RIAL' })).toBe('۱۵,۰۰۰,۰۰۰ ریال')
    expect(formatMoney(15000005n, { currency: 'TOMAN' })).toBe('۱,۵۰۰,۰۰۰ تومان و ۵ ریال')
    expect(formatMoney(-500000n, { currency: 'TOMAN' })).toBe('-۵۰,۰۰۰ تومان')
  })

  it('converts amounts to Persian words accurately', () => {
    expect(numberToPersianWords(0n)).toBe('صفر')
    expect(numberToPersianWords(1500000n)).toBe('یک میلیون و پانصد هزار')
    expect(amountToPersianWords(15000000n, 'RIAL')).toBe('پانزده میلیون ریال')
    expect(amountToPersianWords(15000000n, 'TOMAN')).toBe('یک میلیون و پانصد هزار تومان')
    expect(amountToPersianWords(15000005n, 'TOMAN')).toBe('یک میلیون و پانصد هزار تومان و پنج ریال')
  })
})
