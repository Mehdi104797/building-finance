import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { dataResetService } from '../../services/data-reset.service.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const stats = await dataResetService.getStats()
  return okResponse(stats)
}))
