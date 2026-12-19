import { z } from 'zod'
import { parseBigIntRial } from '#shared/utils/money.js'
import { jalaliToUtcDate } from '#shared/utils/jalali.js'

export const uuidSchema = z.string().uuid('Ø´Ù†Ø§Ø³Ù‡ Ù†Ø§Ù…Ø¹ØªØ¨Ø± Ø§Ø³Øª.')

/**
 * ØªØ¨Ø¯ÛŒÙ„ ÙˆØ±ÙˆØ¯ÛŒ Ù¾ÙˆÙ„ÛŒ (string | integer number | bigint) Ø¨Ù‡ BigInt Ø±ÛŒØ§Ù„ Ù…Ø«Ø¨Øª
 */
export const positiveRialSchema = z.union([z.string(), z.number(), z.bigint()])
  .transform((val, ctx) => {
    try {
      const big = parseBigIntRial(val)
      if (big <= 0n) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Ù…Ø¨Ù„Øº Ø¨Ø§ÛŒØ¯ Ø¨Ø²Ø±Ú¯â€ŒØªØ± Ø§Ø² ØµÙØ± Ø¨Ø§Ø´Ø¯.' })
        return z.NEVER
      }
      return big
    } catch (err) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: err.message })
      return z.NEVER
    }
  })

export const nonNegativeRialSchema = z.union([z.string(), z.number(), z.bigint()])
  .transform((val, ctx) => {
    try {
      const big = parseBigIntRial(val)
      if (big < 0n) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Ù…Ø¨Ù„Øº Ù†Ù…ÛŒâ€ŒØªÙˆØ§Ù†Ø¯ Ù…Ù†ÙÛŒ Ø¨Ø§Ø´Ø¯.' })
        return z.NEVER
      }
      return big
    } catch (err) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: err.message })
      return z.NEVER
    }
  })

/**
 * ØªØ§Ø±ÛŒØ® ÙˆØ±ÙˆØ¯ÛŒ: Ù¾Ø´ØªÛŒØ¨Ø§Ù†ÛŒ Ø§Ø² ØªØ§Ø±ÛŒØ® ISO Ù…ÛŒÙ„Ø§Ø¯ÛŒ (YYYY-MM-DD) ÛŒØ§ ØªØ§Ø±ÛŒØ® Ø´Ù…Ø³ÛŒ (1405/01/15)
 * Ø®Ø±ÙˆØ¬ÛŒ Ù‡Ù…ÛŒØ´Ù‡ Date Ø¯Ø± UTC 00:00:00 Ø¨Ø±Ø§ÛŒ Ø°Ø®ÛŒØ±Ù‡ Ø§Ø³ØªØ§Ù†Ø¯Ø§Ø±Ø¯ Ø¯Ø± PostgreSQL Ø§Ø³Øª.
 */
export const dateInputSchema = z.string().min(8, 'ØªØ§Ø±ÛŒØ® Ù†Ø§Ù…Ø¹ØªØ¨Ø± Ø§Ø³Øª.').transform((val, ctx) => {
  const trimmed = val.trim()
  // ISO YYYY-MM-DD or full ISO timestamp
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/)
  if (isoMatch) {
    const year = Number(isoMatch[1])
    if (year >= 1900 && year <= 2200) {
      const dt = new Date(Date.UTC(year, Number(isoMatch[2]) - 1, Number(isoMatch[3])))
      if (!Number.isNaN(dt.getTime())) return dt
    }
  }
  try {
    return jalaliToUtcDate(trimmed)
  } catch (err) {
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: err.message })
    return z.NEVER
  }
})

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(200).default(25),
  search: z.string().trim().optional().default('')
})
