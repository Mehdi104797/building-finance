import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import { categoryRepository } from '../../repositories/category.repository.js'
import { writeAuditLog } from '../../utils/audit.js'
import prisma from '../../utils/prisma.js'

const createCategorySchema = z.object({
  name: z.string().trim().min(2, 'نام دسته‌بندی الزامی است.').max(100),
  type: z.enum(['INCOME', 'EXPENSE']),
  sortOrder: z.coerce.number().int().default(50)
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const body = await readBody(event)
  const data = createCategorySchema.parse(body)
  const building = await getPrimaryBuildingOrThrow()
  const created = await prisma.$transaction(async (tx) => {
    const cat = await categoryRepository.create({ ...data, buildingId: building.id, isSystem: false }, tx)
    await writeAuditLog(tx, {
      entityType: 'FinancialCategory',
      entityId: cat.id,
      action: 'CREATE',
      summary: `ایجاد دسته‌بندی «${cat.name}»`
    })
    return cat
  })
  setResponseStatus(event, 201)
  return okResponse(created)
}))
