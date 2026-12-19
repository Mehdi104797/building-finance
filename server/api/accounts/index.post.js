import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import { accountRepository } from '../../repositories/account.repository.js'
import { dateInputSchema, nonNegativeRialSchema } from '../../validators/common.js'
import { writeAuditLog } from '../../utils/audit.js'
import prisma from '../../utils/prisma.js'

const createAccountSchema = z.object({
  title: z.string().trim().min(2, 'عنوان حساب الزامی است.').max(200),
  type: z.enum(['CASH', 'BANK', 'OTHER']),
  bankName: z.string().max(100).optional().nullable(),
  accountNumber: z.string().max(100).optional().nullable(),
  cardNumberMasked: z.string().max(50).optional().nullable(),
  openingBalance: nonNegativeRialSchema.default('0'),
  openingDate: dateInputSchema,
  description: z.string().max(1000).optional().nullable()
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const body = await readBody(event)
  const data = createAccountSchema.parse(body)
  const building = await getPrimaryBuildingOrThrow()

  const created = await prisma.$transaction(async (tx) => {
    const acc = await accountRepository.create({ ...data, buildingId: building.id }, tx)
    await writeAuditLog(tx, {
      entityType: 'FinancialAccount',
      entityId: acc.id,
      action: 'CREATE',
      summary: `ایجاد حساب «${acc.title}»`
    })
    return acc
  })

  setResponseStatus(event, 201)
  return okResponse(created)
}))
