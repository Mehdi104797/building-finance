import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import { paginationQuerySchema } from '../../validators/common.js'
import prisma from '../../utils/prisma.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const q = getQuery(event)
  const { page, pageSize, search } = paginationQuerySchema.parse(q)
  const building = await getPrimaryBuildingOrThrow()

  const where = {
    buildingId: building.id,
    deletedAt: null,
    ...(q.type ? { type: q.type } : {}),
    ...(q.unitId ? { unitId: q.unitId } : {}),
    ...(search
      ? {
          OR: [
            { receiptNumber: { contains: search, mode: 'insensitive' } },
            { payerName: { contains: search, mode: 'insensitive' } },
            { receiverName: { contains: search, mode: 'insensitive' } },
            { subject: { contains: search, mode: 'insensitive' } },
            { trackingNumber: { contains: search, mode: 'insensitive' } }
          ]
        }
      : {})
  }

  const [items, total] = await Promise.all([
    prisma.receipt.findMany({
      where,
      orderBy: [{ issuedAt: 'desc' }, { createdAt: 'desc' }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        unit: { select: { id: true, unitNumber: true } },
        transaction: { select: { id: true, transactionNumber: true, type: true } },
        fileDocument: { select: { id: true, originalName: true, mimeType: true } },
        pdfDocument: { select: { id: true, originalName: true } },
        pngDocument: { select: { id: true, originalName: true } }
      }
    }),
    prisma.receipt.count({ where })
  ])

  return okResponse(items, { page, pageSize, total })
}))
