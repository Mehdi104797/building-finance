import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import { buildingRepository } from '../../repositories/building.repository.js'
import { writeAuditLog } from '../../utils/audit.js'
import prisma from '../../utils/prisma.js'

const updateBuildingSchema = z.object({
  name: z.string().min(2, 'عنوان ساختمان الزامی است.').max(200),
  address: z.string().max(500).optional().nullable(),
  floorsCount: z.coerce.number().int().min(1).max(200).optional(),
  unitsCount: z.coerce.number().int().min(0).max(2000).optional(),
  managerName: z.string().max(200).optional().nullable(),
  managerPhone: z.string().max(50).optional().nullable(),
  contactEmail: z.string().max(200).optional().nullable(),
  description: z.string().max(1000).optional().nullable(),
  stampDocumentId: z.string().uuid().optional().nullable(),
  signatureDocumentId: z.string().uuid().optional().nullable()
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const body = await readBody(event)
  const data = updateBuildingSchema.parse(body)
  const current = await getPrimaryBuildingOrThrow()
  const updated = await prisma.$transaction(async (tx) => {
    const res = await buildingRepository.update(current.id, data, tx)
    await writeAuditLog(tx, {
      entityType: 'Building',
      entityId: res.id,
      action: 'UPDATE',
      summary: `به‌روزرسانی اطلاعات ساختمان «${res.name}»`
    })
    return res
  })
  return okResponse(updated)
}))
