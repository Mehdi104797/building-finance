import { z } from 'zod'
import { handleApiRequest, okResponse, AppError } from '../../utils/errors.js'
import { unitRepository } from '../../repositories/unit.repository.js'
import { unitCardRepository } from '../../repositories/unit-card.repository.js'
import { uuidSchema } from '../../validators/common.js'
import { writeAuditLog } from '../../utils/audit.js'
import { normalizeCardNumber, detectBankNameByCard } from '#shared/utils/bank-card.js'
import prisma from '../../utils/prisma.js'

const createCardSchema = z.object({
  unitId: uuidSchema,
  partyType: z.enum(['OWNER', 'RESIDENT']),
  holderName: z.string().trim().min(2, 'نام صاحب کارت الزامی است.').max(200),
  cardNumber: z.string().transform(normalizeCardNumber).refine((v) => v.length === 16, 'شماره کارت باید دقیقاً ۱۶ رقم باشد.'),
  bankName: z.string().trim().max(100).optional().nullable(),
  iban: z.string().trim().max(40).optional().nullable(),
  isDefault: z.boolean().default(false),
  note: z.string().max(500).optional().nullable()
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const body = await readBody(event)
  const data = createCardSchema.parse(body)

  const unit = await unitRepository.findById(data.unitId)
  if (!unit) throw new AppError('UNIT_NOT_FOUND', 'واحد مورد نظر یافت نشد.', 404)

  const detectedBank = data.bankName || detectBankNameByCard(data.cardNumber) || null

  const created = await prisma.$transaction(async (tx) => {
    const dup = await tx.unitBankCard.findFirst({
      where: {
        unitId: data.unitId,
        partyType: data.partyType,
        cardNumber: data.cardNumber,
        deletedAt: null
      }
    })
    if (dup) {
      throw new AppError(
        'DUPLICATE_CARD',
        'این شماره کارت قبلاً برای این واحد و این نقش ثبت شده است.',
        409
      )
    }

    if (data.isDefault) {
      await unitCardRepository.clearDefaultForUnitParty(data.unitId, data.partyType, null, tx)
    }

    const card = await unitCardRepository.create(
      {
        unitId: data.unitId,
        partyType: data.partyType,
        holderName: data.holderName,
        cardNumber: data.cardNumber,
        bankName: detectedBank,
        iban: data.iban || null,
        isDefault: data.isDefault,
        note: data.note || null
      },
      tx
    )

    await writeAuditLog(tx, {
      entityType: 'UnitBankCard',
      entityId: card.id,
      action: 'CREATE',
      summary: `ثبت کارت بانکی (${data.partyType === 'OWNER' ? 'مالک' : 'ساکن'}) برای واحد ${unit.unitNumber}`
    })

    return card
  })

  setResponseStatus(event, 201)
  return okResponse(created)
}))
