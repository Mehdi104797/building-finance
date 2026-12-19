import { z } from 'zod'
import { handleApiRequest, okResponse, AppError } from '../../../utils/errors.js'
import { unitRepository } from '../../../repositories/unit.repository.js'
import { personRepository } from '../../../repositories/person.repository.js'
import { dateInputSchema, uuidSchema } from '../../../validators/common.js'
import { writeAuditLog } from '../../../utils/audit.js'
import prisma from '../../../utils/prisma.js'

const addPartySchema = z.object({
  personId: uuidSchema,
  role: z.enum(['OWNER', 'RESIDENT', 'TENANT', 'REPRESENTATIVE']),
  startDate: dateInputSchema,
  endDate: dateInputSchema.optional().nullable(),
  isPrimary: z.boolean().default(false),
  description: z.string().max(500).optional().nullable()
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const unitId = uuidSchema.parse(getRouterParam(event, 'id'))
  const body = await readBody(event)
  const data = addPartySchema.parse(body)

  if (data.endDate && data.endDate < data.startDate) {
    throw new AppError('INVALID_DATE_RANGE', 'تاریخ پایان نمی‌تواند قبل از تاریخ شروع باشد.', 400)
  }

  const [unit, person] = await Promise.all([
    unitRepository.findById(unitId),
    personRepository.findById(data.personId)
  ])
  if (!unit) throw new AppError('UNIT_NOT_FOUND', 'واحد یافت نشد.', 404)
  if (!person) throw new AppError('PERSON_NOT_FOUND', 'شخص یافت نشد.', 404)

  const created = await prisma.$transaction(async (tx) => {
    const party = await unitRepository.addParty({ ...data, unitId }, tx)
    await writeAuditLog(tx, {
      entityType: 'UnitParty',
      entityId: party.id,
      action: 'CREATE',
      summary: `ثبت ${person.fullName} به عنوان ${data.role} برای واحد ${unit.unitNumber}`
    })
    return party
  })

  setResponseStatus(event, 201)
  return okResponse(created)
}))
