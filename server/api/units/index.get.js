import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import { unitRepository } from '../../repositories/unit.repository.js'
import { chargeService } from '../../services/charge.service.js'
import { paginationQuerySchema } from '../../validators/common.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const query = getQuery(event)
  const { page, pageSize, search } = paginationQuerySchema.parse(query)
  const building = await getPrimaryBuildingOrThrow()

  const { items, total } = await unitRepository.findMany({
    buildingId: building.id,
    search,
    status: query.status || null,
    floor: query.floor ?? null,
    page,
    pageSize
  })

  const enriched = await Promise.all(
    items.map(async (u) => {
      const balance = await chargeService.getUnitBalanceSummary(u.id)
      return { ...u, balance }
    })
  )

  return okResponse(enriched, { page, pageSize, total })
}))
