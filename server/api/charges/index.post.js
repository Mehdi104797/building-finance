import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { chargeService } from '../../services/charge.service.js'
import { dateInputSchema, positiveRialSchema, uuidSchema } from '../../validators/common.js'

const createChargeSchema = z.object({
  unitId: uuidSchema,
  fiscalPeriodId: uuidSchema.optional().nullable(),
  chargeType: z.enum(['MONTHLY_CHARGE', 'OPENING_DEBT', 'SPECIAL_ASSESSMENT', 'PENALTY', 'OTHER']).default('MONTHLY_CHARGE'),
  responsiblePartyType: z.enum(['OWNER', 'RESIDENT']).default('RESIDENT'),
  amount: positiveRialSchema,
  dueDate: dateInputSchema,
  description: z.string().max(1000).optional().nullable()
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const body = await readBody(event)
  const data = createChargeSchema.parse(body)
  const created = await chargeService.createSingle(data)
  setResponseStatus(event, 201)
  return okResponse(created)
}))
