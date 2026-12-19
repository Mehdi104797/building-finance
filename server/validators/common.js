import { z } from 'zod'
import { parseBigIntRial } from '../../shared/utils/money.js'
import { jalaliToUtcDate } from '../../shared/utils/jalali.js'

export const uuidSchema = z.string().uuid('شناسه نامعتبر است.')

/**
 * تبدیل ورودی پولی (string | integer number | bigint) به BigInt ریال مثبت
 */
export const positiveRialSchema = z.union([z.string(), z.number(), z.bigint()])
  .transform((val, ctx) => {
    try {
      const big = parseBigIntRial(val)
      if (big <= 0n) {
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'مبلغ باید بزرگ‌تر از صفر باشد.' })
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
        ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'مبلغ نمی‌تواند منفی باشد.' })
        return z.NEVER
      }
      return big
    } catch (err) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: err.message })
      return z.NEVER
    }
  })

/**
 * تاریخ ورودی: پشتیبانی از تاریخ ISO میلادی (YYYY-MM-DD) یا تاریخ شمسی (1405/01/15)
 * خروجی همیشه Date در UTC 00:00:00 برای ذخیره استاندارد در PostgreSQL است.
 */
export const dateInputSchema = z.string().min(8, 'تاریخ نامعتبر است.').transform((val, ctx) => {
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
