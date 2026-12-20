import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import { unitCardRepository } from '../../repositories/unit-card.repository.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const q = getQuery(event)
  const building = await getPrimaryBuildingOrThrow()
  const items = await unitCardRepository.findMany({
    buildingId: building.id,
    unitId: q.unitId || null,
    partyType: q.partyType || null,
    search: String(q.search || '').trim()
  })
  return okResponse(items)
}))
