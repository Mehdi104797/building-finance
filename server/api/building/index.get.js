import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const building = await getPrimaryBuildingOrThrow()
  return okResponse(building)
}))
