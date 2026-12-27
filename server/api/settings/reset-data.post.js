import { z } from 'zod'
import { handleApiRequest, okResponse, AppError } from '../../utils/errors.js'
import { dataResetService, RESET_SCOPES } from '../../services/data-reset.service.js'

const resetSchema = z.object({
  scope: z.enum(Object.values(RESET_SCOPES)),
  confirmationText: z.string().trim(),
  resetAccountBalances: z.boolean().optional().default(false)
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const body = await readBody(event)
  const data = resetSchema.parse(body)
  if (data.confirmationText !== 'حذف') {
    throw new AppError('CONFIRMATION_REQUIRED', 'برای تأیید نهایی، کلمه «حذف» را دقیقاً وارد کنید.', 400)
  }
  const res = await dataResetService.resetByScope({
    scope: data.scope,
    resetAccountBalances: data.resetAccountBalances
  })
  return okResponse(res)
}))
