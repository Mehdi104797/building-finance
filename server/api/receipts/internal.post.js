import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { receiptService } from '../../services/receipt.service.js'
import { dateInputSchema, positiveRialSchema, uuidSchema } from '../../validators/common.js'

const issueSchema = z.object({
  transactionId: uuidSchema.optional().nullable(),
  unitId: uuidSchema.optional().nullable(),
  issuedAt: dateInputSchema.optional().nullable(),
  payerName: z.string().max(200).optional(),
  receiverName: z.string().max(200).optional(),
  amount: positiveRialSchema.optional().nullable(),
  subject: z.string().max(300).optional(),
  paymentMethod: z.enum(['CASH', 'CARD_TO_CARD', 'BANK_TRANSFER', 'OTHER']).optional().nullable(),
  trackingNumber: z.string().max(100).optional().nullable(),
  description: z.string().max(1000).optional().default(''),
  reissueOfReceiptId: uuidSchema.optional().nullable(),
  displayCurrency: z.enum(['TOMAN', 'RIAL']).optional().nullable()
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const body = await readBody(event)
  const data = issueSchema.parse(body)
  const receipt = await receiptService.issueInternalReceipt(data)
  setResponseStatus(event, 201)
  return okResponse(receipt)
}))
