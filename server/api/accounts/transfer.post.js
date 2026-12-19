import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { transactionService } from '../../services/transaction.service.js'
import { dateInputSchema, positiveRialSchema, uuidSchema } from '../../validators/common.js'

const transferSchema = z.object({
  fromAccountId: uuidSchema,
  toAccountId: uuidSchema,
  amount: positiveRialSchema,
  occurredAt: dateInputSchema,
  trackingNumber: z.string().max(100).optional().nullable(),
  description: z.string().max(500).optional().nullable()
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const body = await readBody(event)
  const data = transferSchema.parse(body)
  const created = await transactionService.createTransfer(data)
  setResponseStatus(event, 201)
  return okResponse(created)
}))
