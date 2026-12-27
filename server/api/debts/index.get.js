import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { debtImportService } from '../../services/debt-import.service.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const query = getQuery(event)
  const data = await debtImportService.getCurrentDebts({
    search: query.search ? String(query.search) : '',
    filter: query.filter ? String(query.filter) : 'ALL'
  })
  return okResponse(data)
}))
