import { describe, it, expect } from 'vitest'
import { computeSha256, detectAllowedFileType } from '../../server/utils/storage.js'

describe('storage security & dedup helpers', () => {
  it('computes deterministic SHA-256 hash', () => {
    const buf = Buffer.from('building-finance-receipt')
    const h1 = computeSha256(buf)
    const h2 = computeSha256(Buffer.from('building-finance-receipt'))
    expect(h1).toBe(h2)
    expect(h1).toHaveLength(64)
  })

  it('detects valid JPEG, PNG, and PDF by magic bytes and rejects fake files', () => {
    expect(detectAllowedFileType(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00]))).toEqual({
      mimeType: 'image/jpeg',
      extension: 'jpg'
    })
    expect(
      detectAllowedFileType(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]))
    ).toEqual({ mimeType: 'image/png', extension: 'png' })
    expect(detectAllowedFileType(Buffer.from('%PDF-1.7\n'))).toEqual({
      mimeType: 'application/pdf',
      extension: 'pdf'
    })
    // فایل متنی/اجرایی تغییرنام‌یافته به jpg باید رد شود
    expect(detectAllowedFileType(Buffer.from('MZ\x90\x00fake-exe'))).toBeNull()
    expect(detectAllowedFileType(Buffer.from('<script>alert(1)</script>'))).toBeNull()
  })
})
