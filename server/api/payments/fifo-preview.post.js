import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { computeFifoAllocations } from '../../services/payment.service.js'
import { positiveRialSchema, uuidSchema } from '../../validators/common.js'

const previewSchema = z.object({
  unitId: uuidSchema,
  amount: positiveRialSchema,
  payerRole: z.enum(['OWNER', 'RESIDENT']).optional().nullable()
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const body = await readBody(event)
  const { unitId, amount, payerRole } = previewSchema.parse(body)
  const plan = await computeFifoAllocations(unitId, amount, payerRole || null)
  return okResponse(plan)
}))
