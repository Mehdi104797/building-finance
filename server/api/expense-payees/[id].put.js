import { z } from 'zod'
import { handleApiRequest, okResponse, AppError } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import { uuidSchema } from '../../validators/common.js'
import { detectBankNameByCard, normalizeCardNumber } from '#shared/utils/bank-card.js'
import { normalizeDigitsToLatin } from '#shared/utils/money.js'
import prisma from '../../utils/prisma.js'

const schema = z.object({
  name: z.string().trim().min(2).max(200),
  roleTitle: z.string().trim().max(150).optional().nullable(),
  defaultCategoryId: uuidSchema.optional().nullable(),
  cardNumber: z.string().trim().max(40).optional().nullable(),
  iban: z.string().trim().max(40).optional().nullable(),
  accountNumber: z.string().trim().max(40).optional().nullable(),
  phone: z.string().trim().max(40).optional().nullable(),
  description: z.string().trim().max(1000).optional().nullable()
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const id = getRouterParam(event, 'id')
  const body = await readBody(event)
  const data = schema.parse(body)
  const building = await getPrimaryBuildingOrThrow()

  const existing = await prisma.expensePayee.findFirst({ where: { id, buildingId: building.id, deletedAt: null } })
  if (!existing) throw new AppError('NOT_FOUND', 'کارت / دریافت‌کننده یافت نشد.', 404)

  const cardDigits = data.cardNumber ? normalizeCardNumber(data.cardNumber) : ''
  if (cardDigits && cardDigits.length !== 16) {
    throw new AppError('INVALID_CARD', 'شماره کارت باید دقیقاً ۱۶ رقم باشد.', 400)
  }
  const ibanClean = data.iban ? normalizeDigitsToLatin(data.iban).replace(/\s+/g, '').toUpperCase() : ''
  const accClean = data.accountNumber ? normalizeDigitsToLatin(data.accountNumber).replace(/\D/g, '') : ''

  const updated = await prisma.expensePayee.update({
    where: { id },
    data: {
      name: data.name,
      roleTitle: data.roleTitle || null,
      defaultCategoryId: data.defaultCategoryId || null,
      cardNumber: cardDigits || null,
      iban: ibanClean || null,
      accountNumber: accClean || null,
      bankName: cardDigits ? (detectBankNameByCard(cardDigits) || null) : null,
      phone: data.phone || null,
      description: data.description || null
    },
    include: {
      defaultCategory: { select: { id: true, name: true } }
    }
  })

  return okResponse(updated)
}))
