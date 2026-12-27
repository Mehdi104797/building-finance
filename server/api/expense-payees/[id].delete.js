import { handleApiRequest, okResponse, AppError } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import prisma from '../../utils/prisma.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const id = getRouterParam(event, 'id')
  const building = await getPrimaryBuildingOrThrow()
  const existing = await prisma.expensePayee.findFirst({ where: { id, buildingId: building.id, deletedAt: null } })
  if (!existing) throw new AppError('NOT_FOUND', 'کارت / دریافت‌کننده یافت نشد.', 404)

  await prisma.expensePayee.update({
    where: { id },
    data: { deletedAt: new Date(), isActive: false }
  })
  return okResponse({ deleted: true })
}))
