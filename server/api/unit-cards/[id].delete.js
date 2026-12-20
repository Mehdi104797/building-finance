import { handleApiRequest, okResponse, AppError } from '../../utils/errors.js'
import { unitCardRepository } from '../../repositories/unit-card.repository.js'
import { uuidSchema } from '../../validators/common.js'
import { writeAuditLog } from '../../utils/audit.js'
import prisma from '../../utils/prisma.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const id = uuidSchema.parse(getRouterParam(event, 'id'))
  const existing = await unitCardRepository.findById(id)
  if (!existing) throw new AppError('CARD_NOT_FOUND', 'کارت بانکی یافت نشد.', 404)

  await prisma.$transaction(async (tx) => {
    await unitCardRepository.softDelete(id, tx)
    await writeAuditLog(tx, {
      entityType: 'UnitBankCard',
      entityId: id,
      action: 'DELETE_SOFT',
      summary: `حذف کارت بانکی واحد ${existing.unit.unitNumber}`
    })
  })

  return okResponse({ deleted: true })
}))
