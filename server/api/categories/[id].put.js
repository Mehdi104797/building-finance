import { z } from 'zod'
import { handleApiRequest, okResponse, AppError } from '../../utils/errors.js'
import { categoryRepository } from '../../repositories/category.repository.js'
import { uuidSchema } from '../../validators/common.js'
import { writeAuditLog } from '../../utils/audit.js'
import prisma from '../../utils/prisma.js'

const updateSchema = z.object({
  name: z.string().trim().min(2, 'نام دسته‌بندی الزامی است.').max(100)
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const id = uuidSchema.parse(getRouterParam(event, 'id'))
  const { name } = updateSchema.parse(await readBody(event))

  const existing = await categoryRepository.findById(id)
  if (!existing) throw new AppError('CATEGORY_NOT_FOUND', 'دسته‌بندی یافت نشد.', 404)

  const updated = await prisma.$transaction(async (tx) => {
    const row = await categoryRepository.update(id, { name }, tx)
    await writeAuditLog(tx, {
      entityType: 'FinancialCategory',
      entityId: id,
      action: 'UPDATE',
      summary: `تغییر نام دسته‌بندی از «${existing.name}» به «${name}»`
    })
    return row
  })

  return okResponse(updated)
}))
