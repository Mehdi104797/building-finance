import { z } from 'zod'
import { handleApiRequest, okResponse, AppError } from '../../utils/errors.js'
import { unitRepository } from '../../repositories/unit.repository.js'
import { uuidSchema } from '../../validators/common.js'
import { writeAuditLog } from '../../utils/audit.js'
import prisma from '../../utils/prisma.js'

const updateUnitSchema = z.object({
  unitNumber: z.string().trim().min(1).max(50).optional(),
  floor: z.coerce.number().int().min(-10).max(200).optional(),
  areaSqm: z.coerce.number().positive().optional().nullable(),
  parkingCount: z.coerce.number().int().min(0).max(20).optional(),
  storageCount: z.coerce.number().int().min(0).max(20).optional(),
  status: z.enum(['ACTIVE', 'VACANT', 'INACTIVE']).optional(),
  ownerName: z.string().trim().max(200).optional().nullable(),
  ownerPhone: z.string().trim().max(50).optional().nullable(),
  residentName: z.string().trim().max(200).optional().nullable(),
  residentPhone: z.string().trim().max(50).optional().nullable(),
  description: z.string().max(1000).optional().nullable()
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const id = uuidSchema.parse(getRouterParam(event, 'id'))
  const body = await readBody(event)
  const data = updateUnitSchema.parse(body)

  const existing = await unitRepository.findById(id)
  if (!existing) throw new AppError('UNIT_NOT_FOUND', 'واحد مورد نظر یافت نشد.', 404)

  const updated = await prisma.$transaction(async (tx) => {
    const res = await unitRepository.update(id, data, tx)
    await writeAuditLog(tx, {
      entityType: 'Unit',
      entityId: id,
      action: 'UPDATE',
      summary: `ویرایش مشخصات واحد ${res.unitNumber}`
    })
    return res
  })

  return okResponse(updated)
}))
