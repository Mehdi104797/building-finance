import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../../utils/errors.js'
import { transactionService } from '../../../services/transaction.service.js'
import { uuidSchema } from '../../../validators/common.js'

const voidSchema = z.object({
  reason: z.string().trim().min(3, 'دلیل ابطال باید حداقل ۳ حرف باشد.').max(500)
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const id = uuidSchema.parse(getRouterParam(event, 'id'))
  const body = await readBody(event)
  const { reason } = voidSchema.parse(body)
  const updated = await transactionService.voidTransaction(id, reason)
  return okResponse(updated)
}))
