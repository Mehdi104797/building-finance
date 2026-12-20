import { z } from 'zod'
import { handleApiRequest, okResponse, AppError } from '../../../utils/errors.js'
import { uuidSchema } from '../../../validators/common.js'
import prisma from '../../../utils/prisma.js'

const schema = z.object({
  text: z.string().trim().min(1, 'متن آیتم چک‌لیست الزامی است.').max(300)
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const noteId = uuidSchema.parse(getRouterParam(event, 'id'))
  const { text } = schema.parse(await readBody(event))

  const note = await prisma.managementNote.findFirst({ where: { id: noteId, deletedAt: null } })
  if (!note) throw new AppError('NOTE_NOT_FOUND', 'یادداشت یافت نشد.', 404)

  const count = await prisma.noteChecklistItem.count({ where: { noteId } })
  const item = await prisma.noteChecklistItem.create({
    data: { noteId, text, sortOrder: count }
  })

  setResponseStatus(event, 201)
  return okResponse(item)
}))
