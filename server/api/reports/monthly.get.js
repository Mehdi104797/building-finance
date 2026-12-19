import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { reportService } from '../../services/report.service.js'

const qSchema = z.object({
  year: z.coerce.number().int().min(1300).max(1500),
  month: z.coerce.number().int().min(1).max(12)
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const { year, month } = qSchema.parse(getQuery(event))
  const report = await reportService.getMonthlyReport(year, month)
  return okResponse(report)
}))
