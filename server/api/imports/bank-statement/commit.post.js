import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../../utils/errors.js'
import { bankStatementService } from '../../../services/bank-statement.service.js'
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
  sourceAccount: z.string().nullable().optional(),
  destinationAccount: z.string().nullable().optional(),
  sourceIban: z.string().nullable().optional(),
  trackingCode: z.string().nullable().optional(),
  depositOrderNo: z.string().nullable().optional(),
  senderName: z.string().nullable().optional(),
  rawDescription: z.string().default(''),
  unitId: uuidSchema.nullable().optional(),
  partyType: z.enum(['OWNER', 'RESIDENT']).default('RESIDENT'),
  saveCardToUnit: z.boolean().default(false),
  isMiscIncome: z.boolean().default(false),
  splitIncomeAmount: positiveRialSchema.nullable().optional(),
  splitIncomeTitle: z.string().max(200).optional().default(''),
  note: z.string().max(1000).optional().default('')
})

const commitSchema = z.object({
  accountId: uuidSchema.nullable().optional(),
  createPayments: z.boolean().default(true),
  rows: z.array(rowSchema).min(1, 'حداقل یک ردیف را برای ذخیره انتخاب کنید.')
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const body = await readBody(event)
  const data = commitSchema.parse(body)
  const result = await bankStatementService.commitRows(data)
  setResponseStatus(event, 201)
  return okResponse(result)
}))
