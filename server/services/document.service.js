import fs from 'node:fs/promises'
import path from 'node:path'
import prisma from '../utils/prisma.js'
import { computeSha256, detectAllowedFileType, saveBufferToStorage, resolveSafeStoragePath, removeStorageFileSafe } from '../utils/storage.js'
import { writeAuditLog } from '../utils/audit.js'
import { AppError } from '../utils/errors.js'

export const documentService = {
  /**
   * ذخیره فایل آپلودشده خارجی با کنترل Magic Bytes، محدودیت حجم و تشخیص تکراری SHA-256
   */
  async uploadExternalDocument({ buffer, originalName, title = null, description = null, documentDate = null, category = 'DOCUMENT', allowReuseIfDuplicate = false }) {
    const config = useRuntimeConfig()
    const maxBytes = Number(config.maxUploadMb || 15) * 1024 * 1024

    if (!Buffer.isBuffer(buffer) || buffer.length === 0) {
      throw new AppError('EMPTY_FILE', 'فایل ارسال‌شده خالی است.', 400)
    }
    if (buffer.length > maxBytes) {
      throw new AppError('FILE_TOO_LARGE', `حجم فایل نباید بیشتر از ${config.maxUploadMb || 15} مگابایت باشد.`, 413)
    }

    const detected = detectAllowedFileType(buffer)
    if (!detected) {
      throw new AppError(
        'INVALID_FILE_TYPE',
        'فرمت واقعی فایل مجاز نیست. فقط فایل‌های JPG، PNG و PDF پذیرفته می‌شوند.',
        400
      )
    }

    const sha256 = computeSha256(buffer)
    const duplicate = await prisma.document.findFirst({
      where: { sha256, deletedAt: null }
    })

    if (duplicate) {
      if (allowReuseIfDuplicate) return { document: duplicate, duplicate: true }
      throw new AppError(
        'DUPLICATE_DOCUMENT',
        `این فایل قبلاً با نام «${duplicate.originalName}» در سیستم بایگانی شده است.`,
        409,
        { existingDocument: { id: duplicate.id, originalName: duplicate.originalName, sha256: duplicate.sha256, mimeType: duplicate.mimeType } }
      )
    }

    const subdir = category === 'RECEIPT' ? 'receipts' : 'documents'
    const stored = await saveBufferToStorage(buffer, subdir, detected.extension)

    try {
      const doc = await prisma.document.create({
        data: {
          originalName: path.basename(originalName || `file.${detected.extension}`),
          storedName: stored.storedName,
          relativePath: stored.relativePath,
          mimeType: detected.mimeType,
          extension: detected.extension,
          sizeBytes: stored.sizeBytes,
          sha256: stored.sha256,
          category,
          title: title || path.basename(originalName || ''),
          description,
          documentDate
        }
      })

      await writeAuditLog(prisma, {
        entityType: 'Document',
        entityId: doc.id,
        action: 'UPLOAD',
        summary: `آپلود سند «${doc.originalName}»`,
        afterData: { mimeType: doc.mimeType, sizeBytes: doc.sizeBytes, sha256: doc.sha256 }
      })

      return { document: doc, duplicate: false }
    } catch (err) {
      await removeStorageFileSafe(stored.relativePath).catch(() => {})
      throw err
    }
  },

  async attachToTransaction(transactionId, documentId, role = 'RECEIPT') {
    const [txRecord, doc] = await Promise.all([
      prisma.transaction.findFirst({ where: { id: transactionId, deletedAt: null } }),
      prisma.document.findFirst({ where: { id: documentId, deletedAt: null } })
    ])
    if (!txRecord) throw new AppError('TRANSACTION_NOT_FOUND', 'تراکنش یافت نشد.', 404)
    if (!doc) throw new AppError('DOCUMENT_NOT_FOUND', 'سند یافت نشد.', 404)

    return prisma.transactionDocument.upsert({
      where: {
        transactionId_documentId_role: { transactionId, documentId, role }
      },
      update: {},
      create: { transactionId, documentId, role }
    })
  },

  async readFileBuffer(documentId) {
    const doc = await prisma.document.findFirst({
      where: { id: documentId, deletedAt: null }
    })
    if (!doc) throw new AppError('DOCUMENT_NOT_FOUND', 'سند یافت نشد.', 404)
    const absPath = resolveSafeStoragePath(doc.relativePath)
    const buffer = await fs.readFile(absPath)
    return { doc, buffer }
  },

  async deleteDocument(documentId, confirmed = false) {
    return prisma.$transaction(async (tx) => {
      const doc = await tx.document.findFirst({
        where: { id: documentId, deletedAt: null },
        include: {
          transactions: true,
          receiptExternalFiles: { where: { deletedAt: null } },
          maintenanceTasks: true
        }
      })
      if (!doc) throw new AppError('DOCUMENT_NOT_FOUND', 'سند یافت نشد.', 404)

      const linkedCount = doc.transactions.length + doc.receiptExternalFiles.length + doc.maintenanceTasks.length
      if (linkedCount > 0 && !confirmed) {
        throw new AppError(
          'CONFIRMATION_REQUIRED',
          `این سند به ${linkedCount} تراکنش یا رسید متصل است. برای حذف، تأیید صریح لازم است.`,
          409,
          { linkedCount }
        )
      }

      if (doc.transactions.length > 0) {
        await tx.transactionDocument.deleteMany({ where: { documentId } })
      }
      if (doc.maintenanceTasks.length > 0) {
        await tx.maintenanceDocument.deleteMany({ where: { documentId } })
      }

      await tx.document.update({
        where: { id: documentId },
        data: { deletedAt: new Date(), isActive: false }
      })

      await writeAuditLog(tx, {
        entityType: 'Document',
        entityId: documentId,
        action: 'DELETE_SOFT',
        summary: `حذف سند «${doc.originalName}»`
      })

      return { deleted: true }
    })
  }
}
