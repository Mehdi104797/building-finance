import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import prisma from '../../utils/prisma.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const q = getQuery(event)
  const building = await getPrimaryBuildingOrThrow()
  const search = String(q.search || '').trim()

  const items = await prisma.importantContact.findMany({
    where: {
      buildingId: building.id,
      deletedAt: null,
      ...(q.roleGroup ? { roleGroup: String(q.roleGroup) } : {}),
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: 'insensitive' } },
              { roleTitle: { contains: search, mode: 'insensitive' } },
              { phone: { contains: search } },
              { description: { contains: search, mode: 'insensitive' } }
            ]
          }
        : {})
    },
    orderBy: [{ isPinned: 'desc' }, { roleGroup: 'asc' }, { fullName: 'asc' }]
  })

  return okResponse(items)
}))
