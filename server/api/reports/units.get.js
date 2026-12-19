import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { reportService } from '../../services/report.service.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const rows = await reportService.getUnitsBalanceReport()
  return okResponse(rows)
}))
