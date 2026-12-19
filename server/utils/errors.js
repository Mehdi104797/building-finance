import { ZodError } from 'zod'

export class AppError extends Error {
  constructor(code, message, statusCode = 400, details = null) {
    super(message)
    this.name = 'AppError'
    this.code = code
    this.statusCode = statusCode
    this.details = details
  }
}

export function serializeJsonSafe(value) {
  if (typeof value === 'bigint') return value.toString()
  if (value instanceof Date) return value.toISOString()
  if (Array.isArray(value)) return value.map(serializeJsonSafe)
  if (value && typeof value === 'object') {
    // Prisma Decimal support (duck-typed without importing runtime internals)
    if (typeof value.toFixed === 'function' && typeof value.d === 'object' && 's' in value) {
      return value.toString()
    }
    const out = {}
    for (const [k, v] of Object.entries(value)) {
      out[k] = serializeJsonSafe(v)
    }
    return out
  }
  return value
}

export function okResponse(data, meta = null) {
  const payload = {
    success: true,
    data: serializeJsonSafe(data)
  }
  if (meta) payload.meta = serializeJsonSafe(meta)
  return payload
}

export function mapErrorToResponse(err) {
  if (err instanceof AppError) {
    return {
      statusCode: err.statusCode,
      body: {
        success: false,
        error: {
          code: err.code,
          message: err.message,
          details: serializeJsonSafe(err.details)
        }
      }
    }
  }

  if (err instanceof ZodError) {
    const fieldErrors = err.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message
    }))
    return {
      statusCode: 400,
      body: {
        success: false,
        error: {
          code: 'VALIDATION_ERROR',
          message: fieldErrors[0]?.message || 'اطلاعات ورودی نامعتبر است.',
          details: fieldErrors
        }
      }
    }
  }

  // خطاهای شناخته‌شده Prisma
  if (err?.code === 'P2002') {
    return {
      statusCode: 409,
      body: {
        success: false,
        error: {
          code: 'UNIQUE_CONSTRAINT',
          message: 'رکوردی با این مشخصات قبلاً ثبت شده است.',
          details: { target: err.meta?.target || null }
        }
      }
    }
  }

  if (err?.code === 'P2025') {
    return {
      statusCode: 404,
      body: {
        success: false,
        error: {
          code: 'NOT_FOUND',
          message: 'رکورد مورد نظر یافت نشد.',
          details: null
        }
      }
    }
  }

  if (err?.code === 'P2003') {
    return {
      statusCode: 409,
      body: {
        success: false,
        error: {
          code: 'FOREIGN_KEY_CONSTRAINT',
          message: 'این رکورد به اطلاعات دیگری متصل است و قابل حذف یا تغییر نیست.',
          details: null
        }
      }
    }
  }

  if (err?.code === 'P2004' || err?.message?.includes('chk_')) {
    return {
      statusCode: 422,
      body: {
        success: false,
        error: {
          code: 'DATABASE_CHECK_FAILED',
          message: 'عملیات با قواعد صحت‌سنجی مالی دیتابیس مغایرت دارد.',
          details: null
        }
      }
    }
  }

  // خطای عمومی بدون افشای جزئیات حساس
  console.error('[API Error]', err?.name || 'Error', err?.code || '', err?.message || err)
  return {
    statusCode: 500,
    body: {
      success: false,
      error: {
        code: 'INTERNAL_ERROR',
        message: 'خطای داخلی سرور رخ داد. لطفاً وضعیت دیتابیس و لاگ سرور را بررسی کنید.',
        details: null
      }
    }
  }
}

export async function handleApiRequest(event, handler) {
  try {
    return await handler()
  } catch (err) {
    const mapped = mapErrorToResponse(err)
    setResponseStatus(event, mapped.statusCode)
    return mapped.body
  }
}
