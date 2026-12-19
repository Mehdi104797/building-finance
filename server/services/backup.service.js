import fs from 'node:fs'
import fsp from 'node:fs/promises'
import path from 'node:path'
import crypto from 'node:crypto'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import archiver from 'archiver'
import AdmZip from 'adm-zip'
import prisma from '../utils/prisma.js'
import { getStorageRoot, getBackupRoot, computeSha256 } from '../utils/storage.js'
import { writeAuditLog } from '../utils/audit.js'
import { AppError } from '../utils/errors.js'

const execFileAsync = promisify(execFile)

function findPgBinary(toolName, envOverride = '') {
  if (envOverride && fs.existsSync(envOverride)) return envOverride

  // جست‌وجوی خودکار در مسیرهای استاندارد نصب PostgreSQL روی ویندوز
  const baseRoots = ['C:\\Program Files\\PostgreSQL', 'C:\\Program Files (x86)\\PostgreSQL']
  for (const root of baseRoots) {
    if (!fs.existsSync(root)) continue
    try {
      const versions = fs.readdirSync(root).sort().reverse()
      for (const ver of versions) {
        const candidate = path.join(root, ver, 'bin', `${toolName}.exe`)
        if (fs.existsSync(candidate)) return candidate
      }
    } catch {
      // ادامه به جست‌وجوی بعدی
    }
  }

  // fallback به نام دستور در PATH
  return toolName
}

function parsePgConnectionUrl(databaseUrl) {
  if (!databaseUrl) {
    throw new AppError('DATABASE_URL_MISSING', 'متغیر DATABASE_URL تنظیم نشده است.', 500)
  }
  const u = new URL(databaseUrl)
  return {
    host: u.hostname,
    port: u.port || '5432',
    user: decodeURIComponent(u.username || 'postgres'),
    password: decodeURIComponent(u.password || ''),
    database: u.pathname.replace(/^\//, '').split('?')[0]
  }
}

async function listFilesRecursive(dirPath, baseDir = dirPath) {
  if (!fs.existsSync(dirPath)) return []
  const entries = await fsp.readdir(dirPath, { withFileTypes: true })
  const files = []
  for (const entry of entries) {
    if (entry.name === '.gitkeep') continue
    const full = path.join(dirPath, entry.name)
    if (entry.isDirectory()) {
      files.push(...(await listFilesRecursive(full, baseDir)))
    } else if (entry.isFile()) {
      const rel = path.relative(baseDir, full).replace(/\\/g, '/')
      files.push({ full, rel })
    }
  }
  return files
}

export const backupService = {
  /**
   * تهیه بسته پشتیبان کامل (PostgreSQL Custom Dump + تمام فایل‌های storage + تنظیمات + manifest با SHA-256)
   */
  async createBackup({ type = 'MANUAL', targetDir = null } = {}) {
    const config = useRuntimeConfig()
    const storageRoot = getStorageRoot()
    const backupRoot = targetDir ? path.resolve(targetDir) : getBackupRoot()
    await fsp.mkdir(backupRoot, { recursive: true })

    const stamp = new Date().toISOString().replace(/[:.]/g, '-')
    const fileName = `building-finance-backup-${stamp}.zip`
    const archivePath = path.join(backupRoot, fileName)
    const tempDir = path.join(backupRoot, `.tmp-${crypto.randomUUID()}`)
    await fsp.mkdir(tempDir, { recursive: true })

    const log = await prisma.backupLog.create({
      data: {
        fileName,
        filePath: archivePath,
        type,
        status: 'RUNNING',
        includesDb: true,
        includesStorage: true
      }
    })

    try {
      // ۱. Dump دیتابیس PostgreSQL
      const pg = parsePgConnectionUrl(process.env.DATABASE_URL)
      const pgDumpBin = findPgBinary('pg_dump', config.pgDumpPath)
      const dumpFile = path.join(tempDir, 'database.dump')

      await execFileAsync(
        pgDumpBin,
        ['-h', pg.host, '-p', pg.port, '-U', pg.user, '-F', 'c', '-f', dumpFile, pg.database],
        { env: { ...process.env, PGPASSWORD: pg.password } }
      )

      const dumpBuf = await fsp.readFile(dumpFile)
      const dumpSha = computeSha256(dumpBuf)

      // ۲. اسنپ‌شات تنظیمات غیرحساس برنامه
      const settings = await prisma.appSetting.findMany()
      const settingsJson = JSON.stringify(settings, null, 2)
      const settingsSha = computeSha256(Buffer.from(settingsJson, 'utf8'))

      // ۳. فهرست تمام فایل‌های receipts و documents و محاسبه SHA-256 هر فایل
      const storageDirs = ['receipts', 'documents']
      const fileEntries = []
      const manifestFiles = [
        { path: 'database.dump', sha256: dumpSha, size: dumpBuf.length },
        { path: 'settings-snapshot.json', sha256: settingsSha, size: Buffer.byteLength(settingsJson, 'utf8') }
      ]

      for (const sd of storageDirs) {
        const absSub = path.join(storageRoot, sd)
        const files = await listFilesRecursive(absSub, storageRoot)
        for (const f of files) {
          const buf = await fsp.readFile(f.full)
          manifestFiles.push({
            path: `storage/${f.rel}`,
            sha256: computeSha256(buf),
            size: buf.length
          })
          fileEntries.push(f)
        }
      }

      const manifest = {
        app: 'building-finance',
        version: '0.1.0',
        createdAt: new Date().toISOString(),
        type,
        databaseName: pg.database,
        fileCount: manifestFiles.length,
        files: manifestFiles
      }

      // ۴. ساخت فایل ZIP نهایی
      await new Promise((resolve, reject) => {
        const output = fs.createWriteStream(archivePath)
        const archive = archiver('zip', { zlib: { level: 6 } })
        output.on('close', resolve)
        archive.on('error', reject)
        archive.pipe(output)

        archive.file(dumpFile, { name: 'database.dump' })
        archive.append(settingsJson, { name: 'settings-snapshot.json' })
        archive.append(JSON.stringify(manifest, null, 2), { name: 'manifest.json' })

        for (const f of fileEntries) {
          archive.file(f.full, { name: `storage/${f.rel}` })
        }

        archive.finalize()
      })

      const stat = await fsp.stat(archivePath)
      const archiveBuf = await fsp.readFile(archivePath)
      const archiveSha = computeSha256(archiveBuf)

      const updated = await prisma.backupLog.update({
        where: { id: log.id },
        data: {
          status: 'SUCCESS',
          sizeBytes: BigInt(stat.size),
          sha256: archiveSha,
          completedAt: new Date()
        }
      })

      await writeAuditLog(prisma, {
        entityType: 'BackupLog',
        entityId: updated.id,
        action: 'BACKUP',
        summary: `تهیه نسخه پشتیبان کامل (${fileName})`
      })

      return updated
    } catch (err) {
      await prisma.backupLog.update({
        where: { id: log.id },
        data: {
          status: 'FAILED',
          errorMessage: err?.message || 'خطا در تهیه نسخه پشتیبان',
          completedAt: new Date()
        }
      }).catch(() => {})
      throw new AppError(
        'BACKUP_FAILED',
        `تهیه نسخه پشتیبان ناموفق بود: ${err?.message || 'خطای نامشخص'}`,
        500
      )
    } finally {
      await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => {})
    }
  },

  /**
   * بررسی صحت کامل فایل Backup (ساختار manifest و Checksum تمام فایل‌ها)
   */
  verifyBackupArchive(archivePath) {
    if (!fs.existsSync(archivePath)) {
      throw new AppError('BACKUP_NOT_FOUND', 'فایل پشتیبان یافت نشد.', 404)
    }

    const zip = new AdmZip(archivePath)
    const manifestEntry = zip.getEntry('manifest.json')
    if (!manifestEntry) {
      throw new AppError('INVALID_BACKUP', 'فایل manifest.json در آرشیو پشتیبان وجود ندارد.', 400)
    }

    const manifest = JSON.parse(manifestEntry.getData().toString('utf8'))
    const failures = []

    for (const item of manifest.files || []) {
      const entry = zip.getEntry(item.path)
      if (!entry) {
        failures.push({ path: item.path, reason: 'فایل در آرشیو موجود نیست' })
        continue
      }
      const sha = computeSha256(entry.getData())
      if (sha !== item.sha256) {
        failures.push({ path: item.path, reason: 'عدم تطابق SHA-256' })
      }
    }

    return {
      valid: failures.length === 0,
      manifest,
      failures
    }
  },

  /**
   * بازیابی کامل از آرشیو پشتیبان (ابتدا صحت‌سنجی، سپس بکاپ ایمنی خودکار، سپس Restore)
   */
  async restoreBackup(archivePath, { skipSafetyBackup = false } = {}) {
    const verification = this.verifyBackupArchive(archivePath)
    if (!verification.valid) {
      throw new AppError(
        'BACKUP_CORRUPTED',
        'فایل پشتیبان ناقص یا آسیب‌دیده است و بازیابی متوقف شد.',
        422,
        { failures: verification.failures }
      )
    }

    if (!skipSafetyBackup) {
      await this.createBackup({ type: 'PRE_RESTORE_SAFETY' })
    }

    const config = useRuntimeConfig()
    const storageRoot = getStorageRoot()
    const tempDir = path.join(getBackupRoot(), `.restore-${crypto.randomUUID()}`)
    await fsp.mkdir(tempDir, { recursive: true })

    try {
      const zip = new AdmZip(archivePath)
      zip.extractAllTo(tempDir, true)

      const dumpFile = path.join(tempDir, 'database.dump')
      const pg = parsePgConnectionUrl(process.env.DATABASE_URL)
      const pgRestoreBin = findPgBinary('pg_restore', config.pgRestorePath)

      await execFileAsync(
        pgRestoreBin,
        ['-h', pg.host, '-p', pg.port, '-U', pg.user, '--clean', '--if-exists', '-d', pg.database, dumpFile],
        { env: { ...process.env, PGPASSWORD: pg.password } }
      )

      // بازیابی فایل‌های storage
      const extractedStorage = path.join(tempDir, 'storage')
      if (fs.existsSync(extractedStorage)) {
        const files = await listFilesRecursive(extractedStorage, extractedStorage)
        for (const f of files) {
          const dest = path.join(storageRoot, f.rel)
          await fsp.mkdir(path.dirname(dest), { recursive: true })
          await fsp.copyFile(f.full, dest)
        }
      }

      await writeAuditLog(prisma, {
        entityType: 'BackupLog',
        entityId: path.basename(archivePath),
        action: 'RESTORE',
        summary: `بازیابی موفق نسخه پشتیبان ${path.basename(archivePath)}`
      })

      return { restored: true, manifest: verification.manifest }
    } finally {
      await fsp.rm(tempDir, { recursive: true, force: true }).catch(() => {})
    }
  }
}
