import { handleApiRequest, okResponse, AppError } from '../../utils/errors.js'
import { unitRepository } from '../../repositories/unit.repository.js'
import { chargeService } from '../../services/charge.service.js'
import { transactionRepository } from '../../repositories/transaction.repository.js'
import { uuidSchema } from '../../validators/common.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const id = uuidSchema.parse(getRouterParam(event, 'id'))
  const unit = await unitRepository.findById(id)
  if (!unit) throw new AppError('UNIT_NOT_FOUND', 'واحد مورد نظر یافت نشد.', 404)

  const [balance, charges, payments] = await Promise.all([
    chargeService.getUnitBalanceSummary(id),
    chargeService.list({ unitId: id, pageSize: 100 }),
    transactionRepository.findMany({ buildingId: unit.buildingId, unitId: id, pageSize: 100 })
  ])

  return okResponse({
    unit,
    balance,
    charges: charges.items,
    transactions: payments.items
  })
}))
