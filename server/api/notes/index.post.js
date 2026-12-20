import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import { dateInputSchema, nonNegativeRialSchema } from '../../validators/common.js'
import prisma from '../../utils/prisma.js'

const createNoteSchema = z.object({
  kind: z.enum(['NOTE', 'FINANCIAL_PLAN', 'BUILDING_PLAN', 'FUTURE_ISSUE', 'DUTY']).default('NOTE'),
  title: z.string().trim().min(2, 'عنوان الزامی است.').max(250),
  body: z.string().max(4000).optional().nullable(),
  priority: z.enum(['NORMAL', 'HIGH', 'URGENT']).default('NORMAL'),
  status: z.enum(['PENDING', 'IN_PROGRESS', 'DONE']).default('PENDING'),
  assigneeName: z.string().trim().max(200).optional().nullable(),
  dueDate: dateInputSchema.optional().nullable(),
  estimatedCost: nonNegativeRialSchema.optional().nullable(),
  isPinned: z.boolean().default(false),
  checklistItems: z.array(z.string().trim().min(1)).optional().default([])
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const data = createNoteSchema.parse(await readBody(event))
  const building = await getPrimaryBuildingOrThrow()

  const created = await prisma.managementNote.create({
    data: {
      buildingId: building.id,
      kind: data.kind,
      title: data.title,
      body: data.body || null,
      priority: data.priority,
      status: data.status,
      assigneeName: data.assigneeName || null,
      dueDate: data.dueDate || null,
      estimatedCost: data.estimatedCost ?? null,
      isPinned: data.isPinned,
      checklist: data.checklistItems.length > 0
        ? {
            create: data.checklistItems.map((text, idx) => ({
              text,
              sortOrder: idx
            }))
          }
        : undefined
    },
    include: {
      checklist: { orderBy: [{ sortOrder: 'asc' }, { createdAt: 'asc' }] }
    }
  })

  setResponseStatus(event, 201)
  return okResponse(created)
}))
