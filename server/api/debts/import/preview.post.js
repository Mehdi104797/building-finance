import { handleApiRequest, okResponse, AppError } from '../../../utils/errors.js'
import { debtImportService } from '../../../services/debt-import.service.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const parts = await readMultipartFormData(event)
  const filePart = parts?.find((p) => p.name === 'file' && p.filename)
  if (!filePart) throw new AppError('FILE_REQUIRED', 'فایل اکسل بدهکاران (.xlsx) ارسال نشده است.', 400)
  const data = await debtImportService.previewExcel(filePart.data, filePart.filename)
  return okResponse(data)
}))
