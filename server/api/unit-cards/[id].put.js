import { z } from 'zod'
import { handleApiRequest, okResponse, AppError } from '../../utils/errors.js'
import { unitCardRepository } from '../../repositories/unit-card.repository.js'
import { uuidSchema } from '../../validators/common.js'
import { writeAuditLog } from '../../utils/audit.js'
import { normalizeCardNumber, detectBankNameByCard } from '#shared/utils/bank-card.js'
import prisma from '../../utils/prisma.js'

const updateCardSchema = z.object({
  partyType: z.enum(['OWNER', 'RESIDENT']).optional(),
  holderName: z.string().trim().min(2).max(200).optional(),
  cardNumber: z.string().transform(normalizeCardNumber).refine((v) => v.length === 16, 'شماره کارت باید دقیقاً ۱۶ رقم باشد.').optional(),
  bankName: z.string().trim().max(100).optional().nullable(),
  iban: z.string().trim().max(40).optional().nullable(),
  isDefault: z.boolean().optional(),
  note: z.string().max(500).optional().nullable()
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const id = uuidSchema.parse(getRouterParam(event, 'id'))
  const body = await readBody(event)
  const data = updateCardSchema.parse(body)

  const existing = await unitCardRepository.findById(id)
  if (!existing) throw new AppError('CARD_NOT_FOUND', 'کارت بانکی یافت نشد.', 404)

  const targetPartyType = data.partyType || existing.partyType
  const targetCardNumber = data.cardNumber || existing.cardNumber
  const detectedBank = data.bankName !== undefined
    ? (data.bankName || detectBankNameByCard(targetCardNumber) || null)
    : undefined

  const updated = await prisma.$transaction(async (tx) => {
    if (data.isDefault) {
      await unitCardRepository.clearDefaultForUnitParty(existing.unitId, targetPartyType, id, tx)
    }
    const card = await unitCardRepository.update(
      id,
      {
        ...data,
        ...(detectedBank !== undefined ? { bankName: detectedBank } : {})
      },
      tx
    )
    await writeAuditLog(tx, {
      entityType: 'UnitBankCard',
      entityId: id,
      action: 'UPDATE',
      summary: `ویرایش کارت بانکی واحد ${existing.unit.unitNumber}`
    })
    return card
  })

  return okResponse(updated)
}))
