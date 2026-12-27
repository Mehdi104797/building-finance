import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import prisma from '../../utils/prisma.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const q = getQuery(event)
  const search = q.search ? String(q.search).trim() : ''
  const fiscalPeriodIds = q.fiscalPeriodIds
    ? String(q.fiscalPeriodIds).split(',').map((s) => s.trim()).filter(Boolean)
    : null

  const building = await getPrimaryBuildingOrThrow()
  const where = {
    buildingId: building.id,
    deletedAt: null,
    ...(search
      ? {
          OR: [
            { name: { contains: search, mode: 'insensitive' } },
            { roleTitle: { contains: search, mode: 'insensitive' } },
            { cardNumber: { contains: search.replace(/\D/g, '') || search } },
            { iban: { contains: search, mode: 'insensitive' } },
            { phone: { contains: search } }
          ]
        }
      : {})
  }

  const payees = await prisma.expensePayee.findMany({
    where,
    include: {
      defaultCategory: { select: { id: true, name: true } }
    },
    orderBy: [{ name: 'asc' }]
  })

  if (payees.length === 0) return okResponse([])

  const txWhere = {
    buildingId: building.id,
    type: 'EXPENSE',
    status: 'POSTED',
    deletedAt: null,
    expensePayeeId: { in: payees.map((p) => p.id) },
    ...(fiscalPeriodIds?.length ? { fiscalPeriodId: { in: fiscalPeriodIds } } : {})
  }

  const txs = await prisma.transaction.findMany({
    where: txWhere,
    select: {
      expensePayeeId: true,
      amount: true,
      paidAt: true,
      occurredAt: true
    }
  })

  const statsMap = new Map()
  for (const t of txs) {
    if (!t.expensePayeeId) continue
    const cur = statsMap.get(t.expensePayeeId) || { totalPaid: 0n, paymentCount: 0, lastPaidAt: null }
    cur.totalPaid += BigInt(t.amount)
    cur.paymentCount += 1
    const dt = t.paidAt || t.occurredAt
    if (dt && (!cur.lastPaidAt || dt > cur.lastPaidAt)) cur.lastPaidAt = dt
    statsMap.set(t.expensePayeeId, cur)
  }

  const items = payees.map((p) => {
    const st = statsMap.get(p.id) || { totalPaid: 0n, paymentCount: 0, lastPaidAt: null }
    return {
      ...p,
      totalPaid: st.totalPaid,
      paymentCount: st.paymentCount,
      lastPaidAt: st.lastPaidAt
    }
  })

  return okResponse(items)
}))
