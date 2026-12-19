import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { chargeService } from '../../services/charge.service.js'
import { dateInputSchema, positiveRialSchema, uuidSchema } from '../../validators/common.js'

const creditSchema = z.object({
  unitId: uuidSchema,
  payerRole: z.enum(['OWNER', 'RESIDENT']).default('RESIDENT'),
  amount: positiveRialSchema,
  occurredAt: dateInputSchema,
  description: z.string().max(1000).optional().nullable()
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const body = await readBody(event)
  const data = creditSchema.parse(body)
  const created = await chargeService.createOpeningCredit(data)
  setResponseStatus(event, 201)
  return okResponse(created)
}))
