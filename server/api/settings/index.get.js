import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import prisma from '../../utils/prisma.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const building = await getPrimaryBuildingOrThrow()
  const settings = await prisma.appSetting.findMany({
    where: { buildingId: building.id },
    orderBy: { key: 'asc' }
  })
  return okResponse(settings)
}))
