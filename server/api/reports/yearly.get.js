import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import { PERSIAN_MONTHS } from '#shared/constants/index.js'
import prisma from '../../utils/prisma.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const query = getQuery(event)
  const year = Number(query.year)
  if (!Number.isInteger(year) || year < 1300 || year > 1500) {
    return okResponse({ year, months: [] })
  }

  const building = await getPrimaryBuildingOrThrow()
  const periods = await prisma.fiscalPeriod.findMany({
    where: { buildingId: building.id, year },
    select: { id: true, month: true, title: true }
  })

  const periodMonthMap = new Map(periods.map((p) => [p.id, p.month]))
  const buckets = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1,
    label: PERSIAN_MONTHS[i],
    income: 0n,
    expense: 0n
  }))

  if (periods.length > 0) {
    const txs = await prisma.transaction.findMany({
      where: {
        buildingId: building.id,
        fiscalPeriodId: { in: periods.map((p) => p.id) },
        status: 'POSTED',
        type: { in: ['INCOME', 'EXPENSE'] },
        deletedAt: null
      },
      select: { fiscalPeriodId: true, type: true, amount: true }
    })

    for (const t of txs) {
      const m = periodMonthMap.get(t.fiscalPeriodId)
      if (!m || m < 1 || m > 12) continue
      const bucket = buckets[m - 1]
      if (t.type === 'INCOME') bucket.income += BigInt(t.amount)
      else if (t.type === 'EXPENSE') bucket.expense += BigInt(t.amount)
    }
  }

  return okResponse({
    year,
    months: buckets
  })
}))
