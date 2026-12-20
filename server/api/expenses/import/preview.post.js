import { handleApiRequest, okResponse, AppError } from '../../../utils/errors.js'
import { expenseImportService } from '../../../services/expense-import.service.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const parts = await readMultipartFormData(event)
  const filePart = parts?.find((p) => p.name === 'file' && p.filename)

  if (!filePart) {
    throw new AppError('FILE_REQUIRED', 'انتخاب فایل Excel صورت‌حساب بانک (.xlsx) الزامی است.', 400)
  }

  const preview = await expenseImportService.previewExcel(filePart.data, filePart.filename)
  return okResponse(preview)
}))
