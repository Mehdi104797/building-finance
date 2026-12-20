import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../../utils/errors.js'
import { uuidSchema } from '../../../validators/common.js'
import prisma from '../../../utils/prisma.js'

const schema = z.object({
  isDone: z.boolean().optional(),
  text: z.string().trim().min(1).max(300).optional()
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const itemId = uuidSchema.parse(getRouterParam(event, 'itemId'))
  const data = schema.parse(await readBody(event))
  const updated = await prisma.noteChecklistItem.update({
    where: { id: itemId },
    data
  })
  return okResponse(updated)
}))
