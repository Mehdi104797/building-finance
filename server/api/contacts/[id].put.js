import { z } from 'zod'
import { handleApiRequest, okResponse, AppError } from '../../utils/errors.js'
import { uuidSchema } from '../../validators/common.js'
import prisma from '../../utils/prisma.js'

const updateSchema = z.object({
  fullName: z.string().trim().min(2).max(200).optional(),
  roleGroup: z.enum(['GUARD', 'BOARD', 'FACILITY', 'CONTRACTOR', 'EMERGENCY', 'OTHER']).optional(),
  roleTitle: z.string().trim().max(150).optional().nullable(),
  phone: z.string().trim().min(3).max(50).optional(),
  secondaryPhone: z.string().trim().max(50).optional().nullable(),
  description: z.string().max(1000).optional().nullable(),
  isPinned: z.boolean().optional()
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const id = uuidSchema.parse(getRouterParam(event, 'id'))
  const data = updateSchema.parse(await readBody(event))

  const existing = await prisma.importantContact.findFirst({ where: { id, deletedAt: null } })
  if (!existing) throw new AppError('CONTACT_NOT_FOUND', 'مخاطب یافت نشد.', 404)

  const updated = await prisma.importantContact.update({ where: { id }, data })
  return okResponse(updated)
}))
