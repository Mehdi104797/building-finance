import { handleApiRequest, okResponse, AppError } from '../../utils/errors.js'
import { receiptService } from '../../services/receipt.service.js'
import { parseBigIntRial } from '../../../shared/utils/money.js'
import { dateInputSchema } from '../../validators/common.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const parts = await readMultipartFormData(event)
  if (!parts || parts.length === 0) {
    throw new AppError('EMPTY_MULTIPART', 'فایل و اطلاعات رسید ارسال نشده است.', 400)
  }

  const fields = {}
  let filePart = null
  for (const part of parts) {
    if (part.name === 'file' && part.filename) {
      filePart = part
    } else if (part.name) {
      fields[part.name] = part.data.toString('utf8')
    }
  }

  if (!filePart && !fields.reuseDocumentId) {
    throw new AppError('FILE_REQUIRED', 'انتخاب فایل تصویر یا PDF رسید الزامی است.', 400)
  }

  const amount = parseBigIntRial(fields.amount)
  if (amount <= 0n) throw new AppError('INVALID_AMOUNT', 'مبلغ رسید باید بزرگ‌تر از صفر باشد.', 400)
  const issuedAt = dateInputSchema.parse(fields.issuedAt)

  const receipt = await receiptService.createExternalReceipt({
    fileBuffer: filePart ? filePart.data : null,
    originalName: filePart ? filePart.filename : null,
    transactionId: fields.transactionId || null,
    unitId: fields.unitId || null,
    issuedAt,
    payerName: fields.payerName || '-',
    receiverName: fields.receiverName || '',
    amount,
    subject: fields.subject || 'رسید خارجی',
    paymentMethod: fields.paymentMethod || null,
    trackingNumber: fields.trackingNumber || null,
    description: fields.description || '',
    reuseDocumentId: fields.reuseDocumentId || null
  })

  setResponseStatus(event, 201)
  return okResponse(receipt)
}))
