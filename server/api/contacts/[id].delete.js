import { handleApiRequest, okResponse, AppError } from '../../utils/errors.js'
import { uuidSchema } from '../../validators/common.js'
import prisma from '../../utils/prisma.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const id = uuidSchema.parse(getRouterParam(event, 'id'))
  const existing = await prisma.importantContact.findFirst({ where: { id, deletedAt: null } })
  if (!existing) throw new AppError('CONTACT_NOT_FOUND', 'مخاطب یافت نشد.', 404)

  await prisma.importantContact.update({
    where: { id },
    data: { deletedAt: new Date() }
  })
  return okResponse({ deleted: true })
}))
