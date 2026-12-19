import { serializeJsonSafe } from './errors.js'

const SENSITIVE_KEYS = new Set([
  'password',
  'database_url',
  'secret',
  'token',
  'accountNumber',
  'cardNumber'
])

function sanitizeForLog(data) {
  if (!data || typeof data !== 'object') return serializeJsonSafe(data)
  if (Array.isArray(data)) return data.map(sanitizeForLog)
  const out = {}
  for (const [k, v] of Object.entries(data)) {
    if (SENSITIVE_KEYS.has(k)) {
      out[k] = '[REDACTED]'
    } else {
      out[k] = sanitizeForLog(v)
    }
  }
  return out
}

export async function writeAuditLog(client, { entityType, entityId, action, summary, beforeData = null, afterData = null }) {
  return client.auditLog.create({
    data: {
      entityType,
      entityId: String(entityId),
      action,
      summary,
      beforeData: beforeData ? sanitizeForLog(beforeData) : undefined,
      afterData: afterData ? sanitizeForLog(afterData) : undefined
    }
  })
}
