import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import { accountRepository } from '../../repositories/account.repository.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const building = await getPrimaryBuildingOrThrow()
  const accounts = await accountRepository.findAll(building.id)
  const enriched = await Promise.all(
    accounts.map(async (acc) => {
      const stats = await accountRepository.calculateBalance(acc.id, null)
      return { ...acc, ...stats }
    })
  )
  return okResponse(enriched)
}))
