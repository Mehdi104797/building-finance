import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../../utils/errors.js'
import { transactionService } from '../../../services/transaction.service.js'
import { dateInputSchema, uuidSchema } from '../../../validators/common.js'

const paySchema = z.object({
  accountId: uuidSchema,
  paidAt: dateInputSchema,
  paymentMethod: z.enum(['CASH', 'CARD_TO_CARD', 'BANK_TRANSFER', 'OTHER']).optional(),
  trackingNumber: z.string().max(100).optional().nullable()
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const id = uuidSchema.parse(getRouterParam(event, 'id'))
  const body = await readBody(event)
  const data = paySchema.parse(body)
  const updated = await transactionService.markExpensePaid(id, data)
  return okResponse(updated)
}))
