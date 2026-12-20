import { handleApiRequest, okResponse, AppError } from '../../../utils/errors.js'
import { personImportService } from '../../../services/person-import.service.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const parts = await readMultipartFormData(event)
  const filePart = parts?.find((p) => p.name === 'file' && p.filename)

  if (!filePart) {
    throw new AppError('FILE_REQUIRED', 'انتخاب فایل Excel (.xlsx) الزامی است.', 400)
  }

  const maxBytes = 10 * 1024 * 1024
  if (filePart.data.length > maxBytes) {
    throw new AppError('FILE_TOO_LARGE', 'حجم فایل Excel نباید بیشتر از ۱۰ مگابایت باشد.', 413)
  }

  const preview = await personImportService.previewExcel(filePart.data, filePart.filename)
  return okResponse(preview)
}))
