import prisma from '../utils/prisma.js'

export const accountRepository = {
  async findAll(buildingId, client = prisma) {
    return client.financialAccount.findMany({
      where: { buildingId, deletedAt: null },
      orderBy: [{ type: 'asc' }, { title: 'asc' }]
    })
  },

  async findById(id, client = prisma) {
    return client.financialAccount.findFirst({
      where: { id, deletedAt: null }
    })
  },

  async create(data, client = prisma) {
    return client.financialAccount.create({ data })
  },

  async update(id, data, client = prisma) {
    return client.financialAccount.update({ where: { id }, data })
  },

  /**
   * محاسبه دقیق موجودی حساب از روی موجودی اولیه و تراکنش‌های قطعی (POSTED)
   * تمام محاسبات با BigInt انجام می‌شوند.
   */
  async calculateBalance(accountId, asOfDate = null, client = prisma) {
    const account = await client.financialAccount.findUnique({
      where: { id: accountId },
      select: { id: true, openingBalance: true }
    })
    if (!account) return null

    const dateFilter = asOfDate ? { lte: asOfDate } : undefined

    const [inAgg, outAgg, transferInAgg, transferOutAgg] = await Promise.all([
      client.transaction.aggregate({
        where: {
          accountId,
          status: 'POSTED',
          direction: 'IN',
          affectsAccountBalance: true,
          deletedAt: null,
          ...(dateFilter ? { paidAt: dateFilter } : {})
        },
        _sum: { amount: true }
      }),
      client.transaction.aggregate({
        where: {
          accountId,
          status: 'POSTED',
          direction: 'OUT',
          affectsAccountBalance: true,
          deletedAt: null,
          ...(dateFilter ? { paidAt: dateFilter } : {})
        },
        _sum: { amount: true }
      }),
      client.transactionTransfer.aggregate({
        where: {
          toAccountId: accountId,
          transaction: {
            status: 'POSTED',
            deletedAt: null,
            ...(dateFilter ? { paidAt: dateFilter } : {})
          }
        },
        _sum: { amount: true }
      }),
      client.transactionTransfer.aggregate({
        where: {
          fromAccountId: accountId,
          transaction: {
            status: 'POSTED',
            deletedAt: null,
            ...(dateFilter ? { paidAt: dateFilter } : {})
          }
        },
        _sum: { amount: true }
      })
    ])

    const opening = BigInt(account.openingBalance || 0n)
    const totalIn = BigInt(inAgg._sum.amount || 0n)
    const totalOut = BigInt(outAgg._sum.amount || 0n)
    const transferIn = BigInt(transferInAgg._sum.amount || 0n)
    const transferOut = BigInt(transferOutAgg._sum.amount || 0n)

    return {
      openingBalance: opening,
      totalIn,
      totalOut,
      transferIn,
      transferOut,
      balance: opening + totalIn - totalOut + transferIn - transferOut
    }
  }
}
