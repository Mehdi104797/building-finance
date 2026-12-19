const ALLOWED_HOSTS = new Set(['127.0.0.1', 'localhost', '[::1]'])
const MUTATING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

function extractHostname(hostHeader) {
  if (!hostHeader) return ''
  const trimmed = hostHeader.trim().toLowerCase()
  if (trimmed.startsWith('[')) {
    const end = trimmed.indexOf(']')
    return end !== -1 ? trimmed.slice(0, end + 1) : trimmed
  }
  return trimmed.split(':')[0]
}

export default defineEventHandler((event) => {
  const path = event.path || ''

  // هدرهای امنیتی پایه
  setResponseHeader(event, 'X-Content-Type-Options', 'nosniff')
  setResponseHeader(event, 'X-Frame-Options', 'SAMEORIGIN')
  setResponseHeader(event, 'Referrer-Policy', 'same-origin')

  // بررسی Host برای مقابله با DNS Rebinding
  const hostHeader = getRequestHeader(event, 'host')
  const hostname = extractHostname(hostHeader)
  if (hostname && !ALLOWED_HOSTS.has(hostname)) {
    setResponseStatus(event, 403)
    return {
      success: false,
      error: {
        code: 'HOST_NOT_ALLOWED',
        message: 'دسترسی فقط از طریق localhost مجاز است.'
      }
    }
  }

  // مقابله با CSRF محلی روی درخواست‌های تغییر وضعیت API
  if (path.startsWith('/api/') && MUTATING_METHODS.has(event.method)) {
    const secFetchSite = (getRequestHeader(event, 'sec-fetch-site') || '').toLowerCase()
    if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'same-site' && secFetchSite !== 'none') {
      setResponseStatus(event, 403)
      return {
        success: false,
        error: {
          code: 'CROSS_ORIGIN_BLOCKED',
          message: 'درخواست تغییر داده از مبدا خارجی مسدود شد.'
        }
      }
    }

    const origin = getRequestHeader(event, 'origin')
    if (origin) {
      try {
        const originUrl = new URL(origin)
        if (!ALLOWED_HOSTS.has(originUrl.hostname.toLowerCase())) {
          setResponseStatus(event, 403)
          return {
            success: false,
            error: {
              code: 'ORIGIN_NOT_ALLOWED',
              message: 'مبدا درخواست مجاز نیست.'
            }
          }
        }
      } catch {
        setResponseStatus(event, 403)
        return {
          success: false,
          error: {
            code: 'INVALID_ORIGIN',
            message: 'هدر Origin نامعتبر است.'
          }
        }
      }
    }
  }
})
