import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import { dateInputSchema, nonNegativeRialSchema, uuidSchema } from '../../validators/common.js'
import { writeAuditLog } from '../../utils/audit.js'
import prisma from '../../utils/prisma.js'

const createSchema = z.object({
  title: z.string().trim().min(2, 'عنوان الزامی است.').max(250),
  description: z.string().max(2000).optional().nullable(),
  unitId: uuidSchema.optional().nullable(),
  reportedAt: dateInputSchema,
  assigneeName: z.string().max(200).optional().nullable(),
  status: z.enum(['NEW', 'REVIEWING', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED']).default('NEW'),
  estimatedCost: nonNegativeRialSchema.optional().nullable(),
  finalCost: nonNegativeRialSchema.optional().nullable()
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const body = await readBody(event)
  const data = createSchema.parse(body)
  const building = await getPrimaryBuildingOrThrow()

  const created = await prisma.$transaction(async (tx) => {
    const task = await tx.maintenanceTask.create({
      data: {
        ...data,
        buildingId: building.id,
        completedAt: data.status === 'COMPLETED' ? new Date() : null
      }
    })
    await writeAuditLog(tx, {
      entityType: 'MaintenanceTask',
      entityId: task.id,
      action: 'CREATE',
      summary: `ثبت پرونده تعمیرات «${task.title}»`
    })
    return task
  })

  setResponseStatus(event, 201)
  return okResponse(created)
}))
