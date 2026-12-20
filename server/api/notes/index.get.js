import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import prisma from '../../utils/prisma.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const q = getQuery(event)
  const building = await getPrimaryBuildingOrThrow()
  const search = String(q.search || '').trim()
  const pinnedOrUrgent = q.pinnedOrUrgent === 'true'
  const pageSize = Math.min(Number(q.pageSize || 100), 200)

  const where = {
    buildingId: building.id,
    deletedAt: null,
    ...(q.kind ? { kind: String(q.kind) } : {}),
    ...(q.excludeKind ? { kind: { not: String(q.excludeKind) } } : {}),
    ...(q.status ? { status: String(q.status) } : {}),
    ...(q.priority ? { priority: String(q.priority) } : {}),
    ...(pinnedOrUrgent
      ? {
          status: { not: 'DONE' },
          OR: [{ isPinned: true }, { priority: 'URGENT' }]
        }
      : {}),
    ...(search
      ? {
          OR: [
            { title: { contains: search, mode: 'insensitive' } },
            { body: { contains: search, mode: 'insensitive' } },
            { assigneeName: { contains: search, mode: 'insensitive' } }
          ]
        }
      : {})
  }

  const items = await prisma.managementNote.findMany({
    where,
    take: pageSize,
    orderBy: [{ isPinned: 'desc' }, { priority: 'desc' }, { createdAt: 'desc' }],
    include: {
      checklist: {
        orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }]
      }
    }
  })

  return okResponse(items)
}))
