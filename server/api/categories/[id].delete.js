import { handleApiRequest, okResponse, AppError } from '../../utils/errors.js'
import { categoryRepository } from '../../repositories/category.repository.js'
import { uuidSchema } from '../../validators/common.js'
import { writeAuditLog } from '../../utils/audit.js'
import prisma from '../../utils/prisma.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const id = uuidSchema.parse(getRouterParam(event, 'id'))
  const existing = await categoryRepository.findById(id)
  if (!existing) throw new AppError('CATEGORY_NOT_FOUND', 'دسته‌بندی یافت نشد.', 404)

  if (existing.code === 'INC_UNIT_CHARGE') {
    throw new AppError('PROTECTED_CATEGORY', 'دسته‌بندی سیستمی «شارژ دریافتی واحدها» قابل حذف نیست.', 409)
  }

  const usedCount = await prisma.transaction.count({
    where: { categoryId: id, deletedAt: null }
  })
  if (usedCount > 0) {
    throw new AppError(
      'CATEGORY_IN_USE',
      `این دسته‌بندی در ${usedCount} تراکنش استفاده شده است و قابل حذف نیست.`,
      409
    )
  }

  await prisma.$transaction(async (tx) => {
    await categoryRepository.update(id, { deletedAt: new Date(), isActive: false }, tx)
    await writeAuditLog(tx, {
      entityType: 'FinancialCategory',
      entityId: id,
      action: 'DELETE_SOFT',
      summary: `حذف دسته‌بندی «${existing.name}»`
    })
  })

  return okResponse({ deleted: true })
}))
