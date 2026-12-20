import { z } from 'zod'
import { handleApiRequest, okResponse, AppError } from '../../utils/errors.js'
import { dateInputSchema, nonNegativeRialSchema, uuidSchema } from '../../validators/common.js'
import prisma from '../../utils/prisma.js'

const updateSchema = z.object({
  kind: z.enum(['NOTE', 'FINANCIAL_PLAN', 'BUILDING_PLAN', 'FUTURE_ISSUE', 'DUTY']).optional(),
  title: z.string().trim().min(2).max(250).optional(),
  body: z.string().max(4000).optional().nullable(),
  priority: z.enum(['NORMAL', 'HIGH', 'URGENT']).optional(),
  status: z.enum(['PENDING', 'IN_PROGRESS', 'DONE']).optional(),
  assigneeName: z.string().trim().max(200).optional().nullable(),
  dueDate: dateInputSchema.optional().nullable(),
  estimatedCost: nonNegativeRialSchema.optional().nullable(),
  isPinned: z.boolean().optional()
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const id = uuidSchema.parse(getRouterParam(event, 'id'))
  const data = updateSchema.parse(await readBody(event))

  const existing = await prisma.managementNote.findFirst({ where: { id, deletedAt: null } })
  if (!existing) throw new AppError('NOTE_NOT_FOUND', 'یادداشت یافت نشد.', 404)

  const updated = await prisma.managementNote.update({
    where: { id },
    data,
    include: {
      checklist: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }
    }
  })

  return okResponse(updated)
}))
