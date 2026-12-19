/**
 * Wrapper استاندارد برای فراخوانی API محلی با استخراج پیام خطای فارسی سرور
 */
export function useApi() {
  async function request(url, options = {}) {
    try {
      const res = await $fetch(url, options)
      if (res && res.success === false) {
        const err = new Error(res.error?.message || 'خطا در انجام عملیات')
        err.code = res.error?.code
        err.details = res.error?.details
        throw err
      }
      return res
    } catch (err) {
      const apiErr = err?.data?.error
      if (apiErr) {
        const wrapped = new Error(apiErr.message || 'خطا در انجام عملیات')
        wrapped.code = apiErr.code
        wrapped.details = apiErr.details
        wrapped.statusCode = err?.statusCode || err?.response?.status
        throw wrapped
      }
      throw err
    }
  }

  return {
    get: (url, query) => request(url, { method: 'GET', query }),
    post: (url, body) => request(url, { method: 'POST', body }),
    put: (url, body) => request(url, { method: 'PUT', body }),
    patch: (url, body) => request(url, { method: 'PATCH', body }),
    del: (url, body) => request(url, { method: 'DELETE', body })
  }
}
