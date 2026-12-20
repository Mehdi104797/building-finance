import { handleApiRequest, okResponse, AppError } from '../../../utils/errors.js'
import { bankStatementService } from '../../../services/bank-statement.service.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const parts = await readMultipartFormData(event)
  const filePart = parts?.find((p) => p.name === 'file' && p.filename)

  if (!filePart) {
    throw new AppError('FILE_REQUIRED', 'انتخاب فایل Excel صورت‌حساب (.xlsx) الزامی است.', 400)
  }

  const maxBytes = 15 * 1024 * 1024
  if (filePart.data.length > maxBytes) {
    throw new AppError('FILE_TOO_LARGE', 'حجم فایل نباید بیشتر از ۱۵ مگابایت باشد.', 413)
  }

  const preview = await bankStatementService.previewExcel(filePart.data, filePart.filename)
  return okResponse(preview)
}))
