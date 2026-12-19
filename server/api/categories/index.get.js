import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import { categoryRepository } from '../../repositories/category.repository.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const query = getQuery(event)
  const building = await getPrimaryBuildingOrThrow()
  const items = await categoryRepository.findAll({
    buildingId: building.id,
    type: query.type || null
  })
  return okResponse(items)
}))
