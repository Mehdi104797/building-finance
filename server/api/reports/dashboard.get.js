import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { reportService } from '../../services/report.service.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const summary = await reportService.getDashboardSummary()
  return okResponse(summary)
}))
