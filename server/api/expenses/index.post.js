import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { transactionService } from '../../services/transaction.service.js'
import { dateInputSchema, positiveRialSchema, uuidSchema } from '../../validators/common.js'

const createExpenseSchema = z.object({
  title: z.string().trim().min(2, 'عنوان هزینه الزامی است.').max(250),
  categoryId: uuidSchema,
  fiscalPeriodId: uuidSchema.optional().nullable(),
  accountId: uuidSchema.optional().nullable(),
  personId: uuidSchema.optional().nullable(),
  counterpartyName: z.string().max(200).optional().nullable(),
  maintenanceTaskId: uuidSchema.optional().nullable(),
  amount: positiveRialSchema,
  occurredAt: dateInputSchema,
  paidAt: dateInputSchema.optional().nullable(),
  paymentMethod: z.enum(['CASH', 'CARD_TO_CARD', 'BANK_TRANSFER', 'OTHER']).optional().nullable(),
  trackingNumber: z.string().max(100).optional().nullable(),
  status: z.enum(['DRAFT', 'UNPAID', 'POSTED']).default('POSTED'),
  description: z.string().max(1000).optional().nullable()
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const body = await readBody(event)
  const data = createExpenseSchema.parse(body)
  const created = await transactionService.createExpense(data)
  setResponseStatus(event, 201)
  return okResponse(created)
}))
