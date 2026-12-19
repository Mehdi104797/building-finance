import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { paymentService } from '../../services/payment.service.js'
import { dateInputSchema, positiveRialSchema, uuidSchema } from '../../validators/common.js'

const createPaymentSchema = z.object({
  unitId: uuidSchema,
  personId: uuidSchema.optional().nullable(),
  payerRole: z.enum(['OWNER', 'RESIDENT']).default('RESIDENT'),
  fiscalPeriodId: uuidSchema.optional().nullable(),
  accountId: uuidSchema.optional().nullable(),
  amount: positiveRialSchema,
  occurredAt: dateInputSchema.optional(),
  paidAt: dateInputSchema,
  paymentMethod: z.enum(['CASH', 'CARD_TO_CARD', 'BANK_TRANSFER', 'OTHER']).default('BANK_TRANSFER'),
  trackingNumber: z.string().max(100).optional().nullable(),
  title: z.string().max(250).optional().nullable(),
  description: z.string().max(1000).optional().nullable(),
  status: z.enum(['DRAFT', 'POSTED']).default('POSTED'),
  allocationMode: z.enum(['FIFO', 'MANUAL', 'NONE']).default('FIFO'),
  allocations: z.array(z.object({
    unitChargeId: uuidSchema,
    allocatedAmount: positiveRialSchema,
    note: z.string().max(300).optional().nullable()
  })).optional()
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const body = await readBody(event)
  const data = createPaymentSchema.parse(body)
  const created = await paymentService.createPayment(data)
  setResponseStatus(event, 201)
  return okResponse(created)
}))
