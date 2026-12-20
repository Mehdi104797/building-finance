import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../../services/context.service.js'
import { unitCardRepository } from '../../../repositories/unit-card.repository.js'
import { uuidSchema } from '../../../validators/common.js'
import { writeAuditLog } from '../../../utils/audit.js'
import { normalizeCardNumber, detectBankNameByCard } from '#shared/utils/bank-card.js'
import prisma from '../../../utils/prisma.js'

const itemSchema = z.object({
  unitId: uuidSchema,
  partyType: z.enum(['OWNER', 'RESIDENT']).default('RESIDENT'),
  identifierType: z.enum(['CARD', 'ACCOUNT', 'IBAN']),
  cardNumber: z.string().optional().default(''),
  iban: z.string().optional().default(''),
  bankName: z.string().optional().default(''),
  holderName: z.string().optional().default('')
})

const commitSchema = z.object({
  items: z.array(itemSchema).min(1, 'حداقل یک کارت یا شماره شبا را انتخاب کنید.')
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const body = await readBody(event)
  const { items } = commitSchema.parse(body)

  const result = await prisma.$transaction(async (tx) => {
    const building = await getPrimaryBuildingOrThrow(tx)
    let createdCount = 0
    let skippedCount = 0

    for (const item of items) {
      const unit = await tx.unit.findFirst({
        where: { id: item.unitId, buildingId: building.id, deletedAt: null }
      })
      if (!unit) {
        skippedCount += 1
        continue
      }

      const normalizedNum = normalizeCardNumber(item.cardNumber)
      const normalizedIban = (item.iban || '').trim().toUpperCase()
      const storedCardNumber = normalizedNum || normalizedIban
      if (!storedCardNumber) {
        skippedCount += 1
        continue
      }

      const dup = await tx.unitBankCard.findFirst({
        where: {
          unitId: unit.id,
          partyType: item.partyType,
          cardNumber: storedCardNumber,
          deletedAt: null
        }
      })
      if (dup) {
        skippedCount += 1
        continue
      }

      const fallbackHolder = item.partyType === 'OWNER'
        ? (unit.ownerName || `مالک واحد ${unit.unitNumber}`)
        : (unit.residentName || `ساکن واحد ${unit.unitNumber}`)

      await unitCardRepository.create(
        {
          unitId: unit.id,
          partyType: item.partyType,
          holderName: item.holderName?.trim() || fallbackHolder,
          cardNumber: storedCardNumber,
          bankName: item.bankName || (item.identifierType === 'CARD' ? detectBankNameByCard(storedCardNumber) : null) || null,
          iban: normalizedIban || null,
          note: item.identifierType === 'ACCOUNT'
            ? 'شماره حساب سپرده (استخراج از صورت‌حساب)'
            : (item.identifierType === 'IBAN' ? 'شماره شبا (استخراج از صورت‌حساب)' : 'استخراج‌شده از صورت‌حساب بانکی')
        },
        tx
      )
      createdCount += 1
    }

    await writeAuditLog(tx, {
      entityType: 'UnitBankCard',
      entityId: building.id,
      action: 'IMPORT',
      summary: `ورود کارت/شبا از اکسل صورت‌حساب: ${createdCount} جدید، ${skippedCount} تکراری`
    })

    return { createdCount, skippedCount }
  })

  setResponseStatus(event, 201)
  return okResponse(result)
}))
