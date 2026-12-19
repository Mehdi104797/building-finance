import { handleApiRequest } from '../../../utils/errors.js'
import { documentService } from '../../../services/document.service.js'
import { uuidSchema } from '../../../validators/common.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const id = uuidSchema.parse(getRouterParam(event, 'id'))
  const query = getQuery(event)
  const mode = query.mode === 'attachment' ? 'attachment' : 'inline'

  const { doc, buffer } = await documentService.readFileBuffer(id)
  const safeFileName = encodeURIComponent(doc.originalName || doc.storedName)

  setResponseHeader(event, 'Content-Type', doc.mimeType)
  setResponseHeader(event, 'Content-Length', String(buffer.length))
  setResponseHeader(event, 'X-Content-Type-Options', 'nosniff')
  setResponseHeader(event, 'Content-Disposition', `${mode}; filename*=UTF-8''${safeFileName}`)

  return buffer
}))
