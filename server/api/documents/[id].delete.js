import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { documentService } from '../../services/document.service.js'
import { uuidSchema } from '../../validators/common.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const id = uuidSchema.parse(getRouterParam(event, 'id'))
  const query = getQuery(event)
  const confirmed = query.confirm === 'true'
  const result = await documentService.deleteDocument(id, confirmed)
  return okResponse(result)
}))
