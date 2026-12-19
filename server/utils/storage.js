import fs from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { AppError } from './errors.js'

const STORAGE_SUBDIRS = ['receipts', 'documents', 'imports', 'backups']

export function getStorageRoot() {
  const config = useRuntimeConfig()
  return path.resolve(process.cwd(), config.storageDir || './storage')
}

export function getBackupRoot() {
  const config = useRuntimeConfig()
  return path.resolve(process.cwd(), config.backupDir || './storage/backups')
}

export async function ensureStorageDirs() {
  const root = getStorageRoot()
  await fs.mkdir(root, { recursive: true })
  for (const dir of STORAGE_SUBDIRS) {
    await fs.mkdir(path.join(root, dir), { recursive: true })
  }
  const backupRoot = getBackupRoot()
  await fs.mkdir(backupRoot, { recursive: true })
  return root
}

/**
 * تبدیل ایمن مسیر نسبی به مسیر مطلق با ممانعت قطعی از Path Traversal
 */
export function resolveSafeStoragePath(relativePath) {
  if (!relativePath || typeof relativePath !== 'string') {
    throw new AppError('INVALID_FILE_PATH', 'مسیر فایل نامعتبر است.', 400)
  }
  const root = getStorageRoot()
  const normalizedRel = relativePath.replace(/\\/g, '/').replace(/^\/+/, '')
  const resolved = path.resolve(root, normalizedRel)
  const rootWithSep = root.endsWith(path.sep) ? root : root + path.sep
  if (resolved !== root && !resolved.startsWith(rootWithSep)) {
    throw new AppError('PATH_TRAVERSAL_BLOCKED', 'دسترسی به مسیر خارج از بایگانی مجاز نیست.', 403)
  }
  return resolved
}

export function computeSha256(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex')
}

/**
 * تشخیص نوع واقعی فایل بر اساس امضای باینری (Magic Bytes)
 */
export function detectAllowedFileType(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer.length < 4) return null

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', extension: 'jpg' }
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer.length >= 8 &&
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', extension: 'png' }
  }

  // PDF: %PDF-
  if (
    buffer.length >= 5 &&
    buffer[0] === 0x25 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x44 &&
    buffer[3] === 0x46 &&
    buffer[4] === 0x2d
  ) {
    return { mimeType: 'application/pdf', extension: 'pdf' }
  }

  return null
}

/**
 * ذخیره ایمن فایل در پوشه storage/<subdir>/<YYYY>/<MM>/<uuid>.<ext>
 */
export async function saveBufferToStorage(buffer, subdir, extension) {
  if (!STORAGE_SUBDIRS.includes(subdir)) {
    throw new AppError('INVALID_STORAGE_DIR', 'پوشه مقصد نامعتبر است.', 400)
  }
  const cleanExt = String(extension).toLowerCase().replace(/[^a-z0-9]/g, '')
  const now = new Date()
  const year = String(now.getUTCFullYear())
  const month = String(now.getUTCMonth() + 1).padStart(2, '0')
  const storedName = `${crypto.randomUUID()}.${cleanExt}`
  const relativePath = `${subdir}/${year}/${month}/${storedName}`
  const absPath = resolveSafeStoragePath(relativePath)

  await fs.mkdir(path.dirname(absPath), { recursive: true })
  await fs.writeFile(absPath, buffer, { flag: 'wx' })

  return {
    storedName,
    relativePath,
    absPath,
    sizeBytes: BigInt(buffer.length),
    sha256: computeSha256(buffer)
  }
}

export async function removeStorageFileSafe(relativePath) {
  try {
    const absPath = resolveSafeStoragePath(relativePath)
    await fs.unlink(absPath)
    return true
  } catch (err) {
    if (err?.code === 'ENOENT') return false
    throw err
  }
}
