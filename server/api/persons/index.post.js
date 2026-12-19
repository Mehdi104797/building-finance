import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { personRepository } from '../../repositories/person.repository.js'
import { writeAuditLog } from '../../utils/audit.js'
import prisma from '../../utils/prisma.js'

const createPersonSchema = z.object({
  fullName: z.string().trim().min(2, 'نام و نام خانوادگی الزامی است.').max(200),
  phone: z.string().trim().max(50).optional().nullable(),
  secondaryPhone: z.string().trim().max(50).optional().nullable(),
  description: z.string().max(1000).optional().nullable()
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const body = await readBody(event)
  const data = createPersonSchema.parse(body)
  const created = await prisma.$transaction(async (tx) => {
    const person = await personRepository.create(data, tx)
    await writeAuditLog(tx, {
      entityType: 'Person',
      entityId: person.id,
      action: 'CREATE',
      summary: `ثبت شخص «${person.fullName}»`
    })
    return person
  })
  setResponseStatus(event, 201)
  return okResponse(created)
}))
