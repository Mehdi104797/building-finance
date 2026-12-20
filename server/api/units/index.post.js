import { z } from 'zod'
import { handleApiRequest, okResponse, AppError } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import { unitRepository } from '../../repositories/unit.repository.js'
import { writeAuditLog } from '../../utils/audit.js'
import prisma from '../../utils/prisma.js'

const createUnitSchema = z.object({
  unitNumber: z.string().trim().min(1, 'شماره واحد الزامی است.').max(50),
  floor: z.coerce.number().int().min(-10).max(200),
  areaSqm: z.coerce.number().positive().optional().nullable(),
  parkingCount: z.coerce.number().int().min(0).max(20).default(0),
  storageCount: z.coerce.number().int().min(0).max(20).default(0),
  status: z.enum(['ACTIVE', 'VACANT', 'INACTIVE']).default('ACTIVE'),
  ownerName: z.string().trim().max(200).optional().nullable(),
  ownerPhone: z.string().trim().max(50).optional().nullable(),
  residentName: z.string().trim().max(200).optional().nullable(),
  residentPhone: z.string().trim().max(50).optional().nullable(),
  description: z.string().max(1000).optional().nullable()
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const body = await readBody(event)
  const data = createUnitSchema.parse(body)
  const building = await getPrimaryBuildingOrThrow()

  const existing = await unitRepository.findByNumber(building.id, data.unitNumber)
  if (existing) {
    throw new AppError('DUPLICATE_UNIT', `واحد شماره «${data.unitNumber}» قبلاً ثبت شده است.`, 409)
  }

  const created = await prisma.$transaction(async (tx) => {
    const unit = await unitRepository.create({ ...data, buildingId: building.id }, tx)
    await writeAuditLog(tx, {
      entityType: 'Unit',
      entityId: unit.id,
      action: 'CREATE',
      summary: `ایجاد واحد شماره ${unit.unitNumber}`
    })
    return unit
  })

  setResponseStatus(event, 201)
  return okResponse(created)
}))
