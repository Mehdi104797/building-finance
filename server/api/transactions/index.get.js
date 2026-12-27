import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import { transactionRepository } from '../../repositories/transaction.repository.js'
import { paginationQuerySchema } from '../../validators/common.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const q = getQuery(event)
  const { page, pageSize, search } = paginationQuerySchema.parse(q)
  const building = await getPrimaryBuildingOrThrow()

  const fiscalPeriodIds = q.fiscalPeriodIds
    ? String(q.fiscalPeriodIds).split(',').map((s) => s.trim()).filter(Boolean)
    : null

  const result = await transactionRepository.findMany({
    buildingId: building.id,
    type: q.type || null,
    sourceType: q.sourceType || null,
    status: q.status || null,
    fiscalPeriodId: q.fiscalPeriodId || null,
    fiscalPeriodIds,
    accountId: q.accountId || null,
    categoryId: q.categoryId || null,
    unitId: q.unitId || null,
    personId: q.personId || null,
    missingReceipt: q.missingReceipt === 'true' ? true : null,
    search,
    page,
    pageSize
  })

  return okResponse(result.items, { page, pageSize, total: result.total })
}))
