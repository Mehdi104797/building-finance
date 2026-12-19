import { handleApiRequest, okResponse, AppError } from '../../utils/errors.js'
import { excelService } from '../../services/excel.service.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const parts = await readMultipartFormData(event)
  const filePart = parts?.find((p) => p.name === 'file' && p.filename)
  const typePart = parts?.find((p) => p.name === 'type')
  const type = typePart ? typePart.data.toString('utf8').toUpperCase() : 'UNITS'

  if (!filePart) {
    throw new AppError('FILE_REQUIRED', 'انتخاب فایل Excel (.xlsx) الزامی است.', 400)
  }

  const preview = await excelService.previewImport(filePart.data, type, filePart.filename)
  return okResponse(preview)
}))
