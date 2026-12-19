import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import { periodRepository } from '../../repositories/period.repository.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const building = await getPrimaryBuildingOrThrow()
  const items = await periodRepository.findAll(building.id)
  return okResponse(items)
}))
