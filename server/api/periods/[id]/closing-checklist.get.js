import { handleApiRequest, okResponse } from '../../../utils/errors.js'
import { closingService } from '../../../services/closing.service.js'
import { uuidSchema } from '../../../validators/common.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const id = uuidSchema.parse(getRouterParam(event, 'id'))
  const checklist = await closingService.getClosingChecklist(id)
  return okResponse(checklist)
}))
