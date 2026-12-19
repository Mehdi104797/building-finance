import { handleApiRequest, okResponse } from '../../utils/errors.js'
import prisma from '../../utils/prisma.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const items = await prisma.backupLog.findMany({
    orderBy: { startedAt: 'desc' },
    take: 50
  })
  return okResponse(items)
}))
