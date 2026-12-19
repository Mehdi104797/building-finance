import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { chargeService } from '../../services/charge.service.js'
import { dateInputSchema, positiveRialSchema, uuidSchema } from '../../validators/common.js'

const bulkChargeSchema = z.object({
  fiscalPeriodId: uuidSchema.optional().nullable(),
  chargeType: z.enum(['MONTHLY_CHARGE', 'OPENING_DEBT', 'SPECIAL_ASSESSMENT', 'PENALTY', 'OTHER']).default('MONTHLY_CHARGE'),
  responsiblePartyType: z.enum(['OWNER', 'RESIDENT']).default('RESIDENT'),
  dueDate: dateInputSchema,
  description: z.string().max(1000).optional().nullable(),
  items: z.array(z.object({
    unitId: uuidSchema,
    amount: positiveRialSchema,
    responsiblePartyType: z.enum(['OWNER', 'RESIDENT']).optional(),
    description: z.string().max(500).optional().nullable()
  })).min(1, 'حداقل یک واحد باید انتخاب شود.')
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const body = await readBody(event)
  const data = bulkChargeSchema.parse(body)
  const result = await chargeService.createBulk(data)
  setResponseStatus(event, 201)
  return okResponse(result)
}))
