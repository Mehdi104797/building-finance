import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { personRepository } from '../../repositories/person.repository.js'
import { paginationQuerySchema } from '../../validators/common.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const query = getQuery(event)
  const { page, pageSize, search } = paginationQuerySchema.parse(query)
  const { items, total } = await personRepository.findMany({ search, page, pageSize })
  return okResponse(items, { page, pageSize, total })
}))
