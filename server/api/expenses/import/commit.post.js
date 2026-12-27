import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../../utils/errors.js'
import { expenseImportService } from '../../../services/expense-import.service.js'
import { positiveRialSchema, uuidSchema } from '../../../validators/common.js'

const rowSchema = z.object({
  fingerprint: z.string().length(64),
  statementAccount: z.string().nullable().optional(),
  rowNumber: z.coerce.number().int().nullable().optional(),
  transferKind: z.string().default('OTHER'),
  amount: positiveRialSchema,
  occurredAt: z.string().min(8),
  transactionTimeText: z.string().nullable().optional(),
  sourceCard: z.string().nullable().optional(),
  destinationCard: z.string().nullable().optional(),
  destinationAccount: z.string().nullable().optional(),
  trackingCode: z.string().nullable().optional(),
  billId: z.string().nullable().optional(),
  payId: z.string().nullable().optional(),
  rawDescription: z.string().default(''),
  title: z.string().trim().min(2, 'عنوان هزینه برای همه ردیف‌های انتخاب‌شده الزامی است.').max(250),
  categoryId: uuidSchema,
  counterpartyName: z.string().max(200).optional().default(''),
  paymentMethod: z.enum(['CASH', 'CARD_TO_CARD', 'BANK_TRANSFER', 'OTHER']).default('BANK_TRANSFER'),
  note: z.string().max(500).optional().default(''),
  expensePayeeId: uuidSchema.nullable().optional(),
  savePayeeCard: z.boolean().optional().default(false)
})

const commitSchema = z.object({
  accountId: uuidSchema,
  rows: z.array(rowSchema).min(1, 'حداقل یک هزینه را برای ذخیره انتخاب کنید.')
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const body = await readBody(event)
  const data = commitSchema.parse(body)
  const result = await expenseImportService.commitRows(data)
  setResponseStatus(event, 201)
  return okResponse(result)
}))
