import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import prisma from '../../utils/prisma.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const q = getQuery(event)
  const building = await getPrimaryBuildingOrThrow()
  const items = await prisma.maintenanceTask.findMany({
    where: {
      buildingId: building.id,
      deletedAt: null,
      ...(q.status ? { status: q.status } : {})
    },
    orderBy: [{ reportedAt: 'desc' }, { createdAt: 'desc' }],
    include: {
      unit: { select: { id: true, unitNumber: true } },
      transactions: { where: { deletedAt: null }, select: { id: true, transactionNumber: true, amount: true, status: true } },
      documents: { include: { document: { select: { id: true, originalName: true, mimeType: true } } } }
    }
  })
  return okResponse(items)
}))
