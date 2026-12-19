import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { chargeService } from '../../services/charge.service.js'
import { paginationQuerySchema } from '../../validators/common.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const q = getQuery(event)
  const { page, pageSize } = paginationQuerySchema.parse(q)
  const result = await chargeService.list({
    unitId: q.unitId || null,
    fiscalPeriodId: q.fiscalPeriodId || null,
    responsiblePartyType: q.responsiblePartyType || null,
    chargeType: q.chargeType || null,
    status: q.status || 'ACTIVE',
    page,
    pageSize
  })
  return okResponse(result.items, { page, pageSize, total: result.total })
}))
