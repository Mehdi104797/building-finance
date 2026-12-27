import { handleApiRequest, okResponse, AppError } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import prisma from '../../utils/prisma.js'

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const id = getRouterParam(event, 'id')
  const q = getQuery(event)
  const fiscalPeriodIds = q.fiscalPeriodIds
    ? String(q.fiscalPeriodIds).split(',').map((s) => s.trim()).filter(Boolean)
    : null

  const building = await getPrimaryBuildingOrThrow()
  const payee = await prisma.expensePayee.findFirst({
    where: { id, buildingId: building.id, deletedAt: null },
    include: {
      defaultCategory: { select: { id: true, name: true } }
    }
  })
  if (!payee) throw new AppError('NOT_FOUND', 'کارت / دریافت‌کننده یافت نشد.', 404)

  const transactions = await prisma.transaction.findMany({
    where: {
      buildingId: building.id,
      expensePayeeId: payee.id,
      type: 'EXPENSE',
      status: 'POSTED',
      deletedAt: null,
      ...(fiscalPeriodIds?.length ? { fiscalPeriodId: { in: fiscalPeriodIds } } : {})
    },
    include: {
      category: { select: { id: true, name: true } },
      receipts: {
        where: { deletedAt: null },
        select: { id: true, receiptNumber: true, type: true }
      },
      documents: {
        include: {
          document: { select: { id: true, originalName: true, mimeType: true } }
        }
      }
    },
    orderBy: [{ paidAt: 'desc' }, { occurredAt: 'desc' }]
  })

  const totalPaid = transactions.reduce((acc, t) => acc + BigInt(t.amount), 0n)

  return okResponse({
    payee,
    totalPaid,
    paymentCount: transactions.length,
    transactions
  })
}))
