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
        // Ø¯Ø± ØµÙˆØ±Øª Ù†Ø¨ÙˆØ¯ ÛŒÚ© ÙˆØ²Ù†ØŒ Ø§Ø¯Ø§Ù…Ù‡ Ù…ÛŒâ€ŒØ¯Ù‡ÛŒÙ…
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
   * ØµØ¯ÙˆØ± Ø±Ø³ÛŒØ¯ Ø¯Ø§Ø®Ù„ÛŒ (Ù‡Ù…Ø±Ø§Ù‡ ØªÙˆÙ„ÛŒØ¯ Ù‡Ù…â€ŒØ²Ù…Ø§Ù† PDF Ùˆ PNG Ø§Ø² ÛŒÚ© Ù‚Ø§Ù„Ø¨ HTML ÙˆØ§Ø­Ø¯)
   * Ù‡ÛŒÚ† ØªØ±Ø§Ú©Ù†Ø´ Ù…Ø§Ù„ÛŒ Ø¬Ø¯ÛŒØ¯ÛŒ Ø§ÛŒØ¬Ø§Ø¯ Ù†Ù…ÛŒâ€ŒÚ©Ù†Ø¯!
   */
  async issueInternalReceipt({
    transactionId = null,
    unitId = null,
    issuedAt = null,
    payerName,
    receiverName,
    amount = null,
    subject,
    paymentMethod = null,
    trackingNumber = null,
    description = '',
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
      if (!linkedTx) throw new AppError('TRANSACTION_NOT_FOUND', 'ØªØ±Ø§Ú©Ù†Ø´ Ù…Ø±ØªØ¨Ø· ÛŒØ§ÙØª Ù†Ø´Ø¯.', 404)
      effectiveUnit = linkedTx.unit
    } else if (unitId) {
      effectiveUnit = await prisma.unit.findFirst({ where: { id: unitId, deletedAt: null } })
    }

    const finalAmount = amount ?? (linkedTx ? BigInt(linkedTx.amount) : null)
    if (!finalAmount || finalAmount <= 0n) {
      throw new AppError('INVALID_AMOUNT', 'Ù…Ø¨Ù„Øº Ø±Ø³ÛŒØ¯ Ù†Ø§Ù…Ø¹ØªØ¨Ø± Ø§Ø³Øª.', 400)
    }

    const finalDate = issuedAt || linkedTx?.paidAt || linkedTx?.occurredAt || todayUtcDateInTehran()
    const finalPayer = payerName || (linkedTx?.type === 'EXPENSE' ? building.name : (linkedTx?.person?.fullName || linkedTx?.counterpartyName || 'Ù¾Ø±Ø¯Ø§Ø®Øªâ€ŒÚ©Ù†Ù†Ø¯Ù‡'))
    const finalReceiver = receiverName || (linkedTx?.type === 'EXPENSE' ? (linkedTx?.counterpartyName || linkedTx?.person?.fullName || 'Ø¯Ø±ÛŒØ§ÙØªâ€ŒÚ©Ù†Ù†Ø¯Ù‡') : (building.managerName || building.name))
    const finalSubject = subject || linkedTx?.title || 'Ø¨Ø§Ø¨Øª Ù¾Ø±Ø¯Ø§Ø®Øª ÙˆØ¬Ù‡'
    const finalMethod = paymentMethod || linkedTx?.paymentMethod || null
    const finalTracking = trackingNumber ?? linkedTx?.trackingNumber ?? null

    // Ø®ÙˆØ§Ù†Ø¯Ù† ÙˆØ§Ø­Ø¯ Ù†Ù…Ø§ÛŒØ´ Ù¾ÛŒØ´â€ŒÙØ±Ø¶ Ø§Ø² ØªÙ†Ø¸ÛŒÙ…Ø§Øª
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

    // Ø¯Ø±ÛŒØ§ÙØª Ø´Ù…Ø§Ø±Ù‡ Ø±Ø³ÛŒØ¯ Ø§ØªÙ…ÛŒÚ© Ù¾ÛŒØ´ Ø§Ø² Ø±Ù†Ø¯Ø± HTML
    const j = toJalaliParts(finalDate)
    const receiptNumber = await prisma.$transaction((tx) => nextDocumentNumber(tx, 'R', j.jy))

    // Ø±Ù†Ø¯Ø± Ù‡Ù…â€ŒØ²Ù…Ø§Ù† PDF Ùˆ PNG Ø§Ø² ÛŒÚ© Ù‚Ø§Ù„Ø¨ HTML ÙˆØ§Ø­Ø¯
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
            title: `Ø±Ø³ÛŒØ¯ Ø¯Ø§Ø®Ù„ÛŒ ${receiptNumber} (PDF)`,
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
            title: `Ø±Ø³ÛŒØ¯ Ø¯Ø§Ø®Ù„ÛŒ ${receiptNumber} (PNG)`,
            documentDate: finalDate
          }
        })

        const receipt = await tx.receipt.create({
          data: {
            buildingId: building.id,
            receiptNumber,
            type: 'INTERNAL',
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
          summary: `ØµØ¯ÙˆØ± Ø±Ø³ÛŒØ¯ Ø¯Ø§Ø®Ù„ÛŒ ${receiptNumber}`,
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
   * Ø«Ø¨Øª Ø±Ø³ÛŒØ¯ Ø®Ø§Ø±Ø¬ÛŒ Ø§Ø² Ø·Ø±ÛŒÙ‚ Ø¢Ù¾Ù„ÙˆØ¯ ÙØ§ÛŒÙ„ JPG/PNG/PDF
   */
  async createExternalReceipt({ fileBuffer, originalName, transactionId = null, unitId = null, issuedAt, payerName, receiverName, amount, subject, paymentMethod = null, trackingNumber = null, description = '', reuseDocumentId = null }) {
    const building = await getPrimaryBuildingOrThrow()
    let docId = reuseDocumentId

    if (!docId) {
      const upload = await documentService.uploadExternalDocument({
        buffer: fileBuffer,
        originalName,
        title: `Ø±Ø³ÛŒØ¯ Ø®Ø§Ø±Ø¬ÛŒ - ${subject}`,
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
        summary: `Ø«Ø¨Øª Ø±Ø³ÛŒØ¯ Ø®Ø§Ø±Ø¬ÛŒ ${receiptNumber}`
      })

      return receipt
    })
  }
}
