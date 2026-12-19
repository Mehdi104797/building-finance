import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../../utils/errors.js'
import { closingService } from '../../../services/closing.service.js'
import { uuidSchema } from '../../../validators/common.js'

const closeSchema = z.object({
  closingNotes: z.string().max(2000).optional().default(''),
  acknowledgeWarnings: z.boolean().optional().default(false)
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const id = uuidSchema.parse(getRouterParam(event, 'id'))
  const body = await readBody(event).catch(() => ({}))
  const data = closeSchema.parse(body || {})
  const updated = await closingService.closePeriod(id, data)
  return okResponse(updated)
}))
