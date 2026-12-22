import fs from 'node:fs/promises'
import path from 'node:path'
import prisma from '../utils/prisma.js'
import { getPrimaryBuildingOrThrow } from './context.service.js'
import { documentService } from './document.service.js'
import { buildInternalReceiptHtml } from '../templates/receipt.html.js'
import { renderHtmlDocument } from '../utils/pdf-renderer.js'
import { saveBufferToStorage, resolveSafeStoragePath, removeStorageFileSafe } from '../utils/storage.js'
import { nextDocumentNumber } from '../utils/sequence.js'
import { writeAuditLog } from '../utils/audit.js'
import { AppError } from '../utils/errors.js'
import { amountToPersianWords } from '#shared/utils/money.js'
import { toJalaliParts, todayUtcDateInTehran } from '#shared/utils/jalali.js'

let cachedFontCss = null

async function getEmbeddedVazirmatnFontCss() {
  if (cachedFontCss !== null) return cachedFontCss
  try {
    const baseDir = path.resolve(process.cwd(), 'node_modules/@fontsource/vazirmatn/files')
    const weights = [
      { weight: 400, file: 'vazirmatn-arabic-400-normal.woff2' },
      { weight: 500, file: 'vazirmatn-arabic-500-normal.woff2' },
      { weight: 600, file: 'vazirmatn-arabic-600-normal.woff2' },
      { weight: 700, file: 'vazirmatn-arabic-700-normal.woff2' }
    ]
    const rules = []
    for (const w of weights) {
      try {
        const buf = await fs.readFile(path.join(baseDir, w.file))
        rules.push(`@font-face { font-family: "Vazirmatn"; font-weight: ${w.weight}; font-style: normal; font-display: block; src: url("data:font/woff2;base64,${buf.toString('base64')}") format("woff2"); }`)
      } catch {
        // در صورت نبود یک وزن، ادامه می‌دهیم
      }
    }
    cachedFontCss = rules.join('\n')
  } catch {
    cachedFontCss = ''
  }
  return cachedFontCss
}

async function documentToDataUri(doc) {
  if (!doc) return null
  try {
    const abs = resolveSafeStoragePath(doc.relativePath)
    const buf = await fs.readFile(abs)
    return `data:${doc.mimeType};base64,${buf.toString('base64')}`
  } catch {
    return null
  }
}

export const receiptService = {
  /**
   * صدور رسید داخلی (همراه تولید هم‌زمان PDF و PNG از یک قالب HTML واحد)
   * هیچ تراکنش مالی جدیدی ایجاد نمی‌کند!
   */
  async issueInternalReceipt({
    transactionId = null,
    unitId = null,
    issuedAt = null,
    templateType = null,
    payerName,
    receiverName,
    amount = null,
    subject,
    paymentMethod = null,
    trackingNumber = null,
    description = '',
    signatories = null,
    lineItems = null,
    reissueOfReceiptId = null,
    displayCurrency = null
  }) {
    const building = await getPrimaryBuildingOrThrow()
    let linkedTx = null
    let effectiveUnit = null

    if (transactionId) {
      linkedTx = await prisma.transaction.findFirst({
        where: { id: transactionId, deletedAt: null },
        include: { unit: true, person: true }
      })
      if (!linkedTx) throw new AppError('TRANSACTION_NOT_FOUND', 'تراکنش مرتبط یافت نشد.', 404)
      effectiveUnit = linkedTx.unit
    } else if (unitId) {
      effectiveUnit = await prisma.unit.findFirst({ where: { id: unitId, deletedAt: null } })
    }

    const finalAmount = amount ?? (linkedTx ? BigInt(linkedTx.amount) : null)
    if (!finalAmount || finalAmount <= 0n) {
      throw new AppError('INVALID_AMOUNT', 'مبلغ رسید نامعتبر است.', 400)
    }

    const finalDate = issuedAt || linkedTx?.paidAt || linkedTx?.occurredAt || todayUtcDateInTehran()
    const finalPayer = payerName || (linkedTx?.type === 'EXPENSE' ? building.name : (linkedTx?.person?.fullName || linkedTx?.counterpartyName || 'پرداخت‌کننده'))
    const finalReceiver = receiverName || (linkedTx?.type === 'EXPENSE' ? (linkedTx?.counterpartyName || linkedTx?.person?.fullName || 'دریافت‌کننده') : (building.managerName || building.name))
    const finalSubject = subject || linkedTx?.title || 'بابت پرداخت وجه'
    const finalMethod = paymentMethod || linkedTx?.paymentMethod || null
    const finalTracking = trackingNumber ?? linkedTx?.trackingNumber ?? null

    // خواندن واحد نمایش پیش‌فرض از تنظیمات
    let currency = displayCurrency
    if (!currency) {
      const setting = await prisma.appSetting.findUnique({
        where: { buildingId_key: { buildingId: building.id, key: 'display_currency' } }
      })
      currency = setting?.value === 'RIAL' ? 'RIAL' : 'TOMAN'
    }

    const footerSetting = await prisma.appSetting.findUnique({
      where: { buildingId_key: { buildingId: building.id, key: 'receipt_footer_note' } }
    })

    const amountInWords = amountToPersianWords(finalAmount, currency)

    const finalTemplateType = templateType || (linkedTx?.type === 'EXPENSE' ? 'EXPENSE_MINUTES' : 'PAYMENT_RECEIPT')
    const finalSignatories = (Array.isArray(signatories) && signatories.length > 0)
      ? signatories.map((s) => ({
          role: String(s.role || '').trim(),
          name: String(s.name || '').trim(),
          useBuildingStamp: Boolean(s.useBuildingStamp)
        }))
      : (finalTemplateType === 'EXPENSE_MINUTES'
          ? [
              { role: 'مدیر ساختمان', name: building.managerName || '', useBuildingStamp: true },
              { role: 'شاهد اول', name: '', useBuildingStamp: false },
              { role: 'شاهد دوم', name: '', useBuildingStamp: false }
            ]
          : [
              { role: 'امضای پرداخت‌کننده', name: finalPayer || '', useBuildingStamp: false },
              { role: 'مهر و امضای دریافت‌کننده / مدیر ساختمان', name: finalReceiver || '', useBuildingStamp: true }
            ])

    const finalLineItems = (Array.isArray(lineItems) && lineItems.length > 0)
      ? lineItems.map((it) => ({
          title: String(it.title || '').trim(),
          amount: String(it.amount)
        }))
      : null

    // دریافت شماره رسید اتمیک پیش از رندر HTML
    const j = toJalaliParts(finalDate)
    const receiptNumber = await prisma.$transaction((tx) => nextDocumentNumber(tx, 'R', j.jy))

    // رندر هم‌زمان PDF و PNG از یک قالب HTML واحد
    const [fontCss, stampDataUri, signatureDataUri] = await Promise.all([
      getEmbeddedVazirmatnFontCss(),
      documentToDataUri(building.stampDocument),
      documentToDataUri(building.signatureDocument)
    ])

    const html = buildInternalReceiptHtml({
      buildingName: building.name,
      buildingAddress: building.address || '',
      buildingPhone: building.managerPhone || '',
      receiptNumber,
      templateType: finalTemplateType,
      issuedAt: finalDate,
      payerName: finalPayer,
      receiverName: finalReceiver,
      amountRial: finalAmount,
      amountInWords,
      subject: finalSubject,
      unitNumber: effectiveUnit?.unitNumber || null,
      paymentMethod: finalMethod,
      trackingNumber: finalTracking,
      description,
      signatories: finalSignatories,
      lineItems: finalLineItems,
      footerNote: footerSetting?.value || undefined,
      displayCurrency: currency,
      fontCss,
      stampDataUri,
      signatureDataUri
    })

    const { pdfBuffer, pngBuffer } = await renderHtmlDocument(html, {
      pdf: true,
      png: true,
      pngSelector: '#receipt-root',
      pdfFormat: 'A5',
      landscape: true
    })

    const savedPdf = await saveBufferToStorage(pdfBuffer, 'receipts', 'pdf')
    const savedPng = await saveBufferToStorage(pngBuffer, 'receipts', 'png')

    try {
      return await prisma.$transaction(async (tx) => {
        const pdfDoc = await tx.document.create({
          data: {
            originalName: `${receiptNumber}.pdf`,
            storedName: savedPdf.storedName,
            relativePath: savedPdf.relativePath,
            mimeType: 'application/pdf',
            extension: 'pdf',
            sizeBytes: savedPdf.sizeBytes,
            sha256: savedPdf.sha256,
            category: 'RECEIPT',
            title: `رسید داخلی ${receiptNumber} (PDF)`,
            documentDate: finalDate
          }
        })

        const pngDoc = await tx.document.create({
          data: {
            originalName: `${receiptNumber}.png`,
            storedName: savedPng.storedName,
            relativePath: savedPng.relativePath,
            mimeType: 'image/png',
            extension: 'png',
            sizeBytes: savedPng.sizeBytes,
            sha256: savedPng.sha256,
            category: 'RECEIPT',
            title: `رسید داخلی ${receiptNumber} (PNG)`,
            documentDate: finalDate
          }
        })

        const receipt = await tx.receipt.create({
          data: {
            buildingId: building.id,
            receiptNumber,
            type: 'INTERNAL',
            templateType: finalTemplateType,
            transactionId: linkedTx?.id || null,
            unitId: effectiveUnit?.id || null,
            issuedAt: finalDate,
            payerName: finalPayer,
            receiverName: finalReceiver,
            amount: finalAmount,
            amountInWords,
            subject: finalSubject,
            paymentMethod: finalMethod,
            trackingNumber: finalTracking,
            description: description || null,
            signatories: finalSignatories,
            lineItems: finalLineItems,
            pdfDocumentId: pdfDoc.id,
            pngDocumentId: pngDoc.id,
            reissueOfReceiptId
          },
          include: {
            pdfDocument: true,
            pngDocument: true,
            unit: true,
            transaction: { select: { id: true, transactionNumber: true, type: true } }
          }
        })

        if (linkedTx) {
          await tx.transactionDocument.createMany({
            data: [
              { transactionId: linkedTx.id, documentId: pdfDoc.id, role: 'GENERATED_PDF' },
              { transactionId: linkedTx.id, documentId: pngDoc.id, role: 'GENERATED_PNG' }
            ],
            skipDuplicates: true
          })
        }

        await writeAuditLog(tx, {
          entityType: 'Receipt',
          entityId: receipt.id,
          action: 'ISSUE_RECEIPT',
          summary: `صدور رسید داخلی ${receiptNumber}`,
          afterData: { receiptNumber, amount: finalAmount, transactionId: linkedTx?.id || null }
        })

        return receipt
      })
    } catch (err) {
      await removeStorageFileSafe(savedPdf.relativePath).catch(() => {})
      await removeStorageFileSafe(savedPng.relativePath).catch(() => {})
      throw err
    }
  },

  /**
   * ثبت رسید خارجی از طریق آپلود فایل JPG/PNG/PDF
   */
  async createExternalReceipt({ fileBuffer, originalName, transactionId = null, unitId = null, issuedAt, payerName, receiverName, amount, subject, paymentMethod = null, trackingNumber = null, description = '', reuseDocumentId = null }) {
    const building = await getPrimaryBuildingOrThrow()
    let docId = reuseDocumentId

    if (!docId) {
      const upload = await documentService.uploadExternalDocument({
        buffer: fileBuffer,
        originalName,
        title: `رسید خارجی - ${subject}`,
        description,
        documentDate: issuedAt,
        category: 'RECEIPT'
      })
      docId = upload.document.id
    }

    const j = toJalaliParts(issuedAt)
    return prisma.$transaction(async (tx) => {
      const receiptNumber = await nextDocumentNumber(tx, 'RX', j.jy)
      const receipt = await tx.receipt.create({
        data: {
          buildingId: building.id,
          receiptNumber,
          type: 'EXTERNAL',
          transactionId: transactionId || null,
          unitId: unitId || null,
          issuedAt,
          payerName: payerName || '-',
          receiverName: receiverName || building.name,
          amount,
          amountInWords: amountToPersianWords(amount, 'RIAL'),
          subject,
          paymentMethod,
          trackingNumber,
          description: description || null,
          fileDocumentId: docId
        },
        include: {
          fileDocument: true,
          unit: true,
          transaction: { select: { id: true, transactionNumber: true } }
        }
      })

      if (transactionId) {
        await tx.transactionDocument.upsert({
          where: {
            transactionId_documentId_role: {
              transactionId,
              documentId: docId,
              role: 'RECEIPT'
            }
          },
          update: {},
          create: {
            transactionId,
            documentId: docId,
            role: 'RECEIPT'
          }
        })
      }

      await writeAuditLog(tx, {
        entityType: 'Receipt',
        entityId: receipt.id,
        action: 'UPLOAD',
        summary: `ثبت رسید خارجی ${receiptNumber}`
      })

      return receipt
    })
  }
}
