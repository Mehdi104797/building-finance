import crypto from 'node:crypto'

/**
 * تولید شماره سند یکتا و اتمیک بر اساس پیشوند و سال شمسی
 * باید درون prisma.$transaction فراخوانی شود تا در صورت rollback شماره از دست نرود.
 */
export async function nextDocumentNumber(tx, prefix, jalaliYear, padLength = 4) {
  const cleanPrefix = String(prefix).toUpperCase().replace(/[^A-Z0-9]/g, '')
  const year = Number(jalaliYear)
  const rows = await tx.$queryRaw`
    INSERT INTO document_sequences (id, prefix, fiscal_year, last_value, updated_at)
    VALUES (${crypto.randomUUID()}::uuid, ${cleanPrefix}, ${year}, 1, NOW())
    ON CONFLICT (prefix, fiscal_year)
    DO UPDATE SET last_value = document_sequences.last_value + 1, updated_at = NOW()
    RETURNING last_value
  `
  const seq = Number(rows[0].last_value)
  return `${cleanPrefix}-${year}-${String(seq).padStart(padLength, '0')}`
}
