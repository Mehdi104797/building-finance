import { handleApiRequest, okResponse, AppError } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import { documentService } from '../../services/document.service.js'
import { buildingRepository } from '../../repositories/building.repository.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const parts = await readMultipartFormData(event)
  const filePart = parts?.find((p) => p.name === 'file' && p.filename)
  const kindPart = parts?.find((p) => p.name === 'kind')
  const kind = kindPart ? kindPart.data.toString('utf8') : 'stamp'

  if (!filePart) throw new AppError('FILE_REQUIRED', 'فایل تصویر ارسال نشده است.', 400)
  if (!['stamp', 'signature'].includes(kind)) throw new AppError('INVALID_KIND', 'نوع تصویر باید stamp یا signature باشد.', 400)

  const building = await getPrimaryBuildingOrThrow()
  const upload = await documentService.uploadExternalDocument({
    buffer: filePart.data,
    originalName: filePart.filename,
    title: kind === 'stamp' ? 'مهر ساختمان' : 'امضای مدیر ساختمان',
    category: 'DOCUMENT',
    allowReuseIfDuplicate: true
  })

  if (!upload.document.mimeType.startsWith('image/')) {
    throw new AppError('IMAGE_REQUIRED', 'برای مهر یا امضا فقط تصویر JPG یا PNG مجاز است.', 400)
  }

  const updateData = kind === 'stamp'
    ? { stampDocumentId: upload.document.id }
    : { signatureDocumentId: upload.document.id }

  const updated = await buildingRepository.update(building.id, updateData)
  return okResponse(updated)
}))
