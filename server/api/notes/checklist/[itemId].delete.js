import { handleApiRequest, okResponse } from '../../../utils/errors.js'
import { uuidSchema } from '../../../validators/common.js'
import prisma from '../../../utils/prisma.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const itemId = uuidSchema.parse(getRouterParam(event, 'itemId'))
  await prisma.noteChecklistItem.delete({ where: { id: itemId } })
  return okResponse({ deleted: true })
}))
