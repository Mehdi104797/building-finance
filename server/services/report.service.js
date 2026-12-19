import prisma from '../utils/prisma.js'
import { accountRepository } from '../repositories/account.repository.js'
import { chargeService } from './charge.service.js'
import { getPrimaryBuildingOrThrow } from './context.service.js'
import { toJalaliParts, getJalaliMonthRangeUtc } from '#shared/utils/jalali.js'

export const reportService = {
  /**
   * Ø¢Ù…Ø§Ø± Ø²Ù†Ø¯Ù‡ Ø¯Ø§Ø´Ø¨ÙˆØ±Ø¯ â€” ØªÙ…Ø§Ù… Ø§Ø¹Ø¯Ø§Ø¯ Ø§Ø² PostgreSQL Ù…Ø­Ø§Ø³Ø¨Ù‡ Ù…ÛŒâ€ŒØ´ÙˆÙ†Ø¯
   */
  async getDashboardSummary() {
    const building = await getPrimaryBuildingOrThrow()
    const accounts = await accountRepository.findAll(building.id)

    let totalBalance = 0n
    const accountBalances = []
    for (const acc of accounts) {
      const bal = await accountRepository.calculateBalance(acc.id, null)
      totalBalance += bal.balance
      accountBalances.push({
        id: acc.id,
        title: acc.title,
        type: acc.type,
        balance: bal.balance
      })
    }

    const now = new Date()
    const jNow = toJalaliParts(now)
    const range = getJalaliMonthRangeUtc(jNow.jy, jNow.jm)

    const [
      unitPaymentsMonth,
      miscIncomesMonth,
      expensesMonth,
      unpaidExpenses,
      issuedReceiptsCount,
      recentTransactions,
      units
    ] = await Promise.all([
      prisma.transaction.aggregate({
        where: {
          buildingId: building.id,
          type: 'INCOME',
          sourceType: 'UNIT_PAYMENT',
          status: 'POSTED',
          deletedAt: null,
          paidAt: { gte: range.startDate, lte: range.endDate }
        },
        _sum: { amount: true }
      }),
      prisma.transaction.aggregate({
        where: {
          buildingId: building.id,
          type: 'INCOME',
          sourceType: 'MISC_INCOME',
          status: 'POSTED',
          deletedAt: null,
          paidAt: { gte: range.startDate, lte: range.endDate }
        },
        _sum: { amount: true }
      }),
      prisma.transaction.aggregate({
        where: {
          buildingId: building.id,
          type: 'EXPENSE',
          status: 'POSTED',
          deletedAt: null,
          paidAt: { gte: range.startDate, lte: range.endDate }
        },
        _sum: { amount: true }
      }),
      prisma.transaction.aggregate({
        where: {
          buildingId: building.id,
          type: 'EXPENSE',
          status: 'UNPAID',
          deletedAt: null
        },
        _sum: { amount: true },
        _count: { id: true }
      }),
      prisma.receipt.count({ where: { buildingId: building.id, deletedAt: null } }),
      prisma.transaction.findMany({
        where: { buildingId: building.id, deletedAt: null },
        orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
        take: 8,
        include: {
          unit: { select: { unitNumber: true } },
          category: { select: { name: true } },
          account: { select: { title: true } }
        }
      }),
      prisma.unit.findMany({ where: { buildingId: building.id, deletedAt: null }, select: { id: true } })
    ])

    let totalDebt = 0n
    let totalCredit = 0n
    for (const u of units) {
      const summary = await chargeService.getUnitBalanceSummary(u.id)
      totalDebt += summary.total.debtAmount
      totalCredit += summary.total.creditAmount
    }

    const monthUnitIncome = BigInt(unitPaymentsMonth._sum.amount || 0n)
    const monthMiscIncome = BigInt(miscIncomesMonth._sum.amount || 0n)
    const monthTotalIncome = monthUnitIncome + monthMiscIncome
    const monthExpense = BigInt(expensesMonth._sum.amount || 0n)

    return {
      currentPeriodTitle: range.title,
      totalBalance,
      monthUnitIncome,
      monthMiscIncome,
      monthTotalIncome,
      monthExpense,
      monthNetBalance: monthTotalIncome - monthExpense,
      totalDebt,
      totalCredit,
      issuedReceiptsCount,
      unpaidExpensesCount: unpaidExpenses._count.id,
      unpaidExpensesTotal: BigInt(unpaidExpenses._sum.amount || 0n),
      accountBalances,
      recentTransactions
    }
  },

  /**
   * Ú¯Ø²Ø§Ø±Ø´ Ù…Ø§Ù‡Ø§Ù†Ù‡ Ø´Ø§Ù…Ù„ Ù…ÙˆØ¬ÙˆØ¯ÛŒ Ø§Ø¨ØªØ¯Ø§ Ùˆ Ù¾Ø§ÛŒØ§Ù† Ù…Ø§Ù‡ Ùˆ ØªÙÚ©ÛŒÚ© Ù¾Ø±Ø¯Ø§Ø®Øª ÙˆØ§Ø­Ø¯Ù‡Ø§ Ø§Ø² Ø³Ø§ÛŒØ± Ø¯Ø±Ø¢Ù…Ø¯Ù‡Ø§
   */
  async getMonthlyReport(year, month) {
    const building = await getPrimaryBuildingOrThrow()
    const range = getJalaliMonthRangeUtc(Number(year), Number(month))
    const dayBeforeStart = new Date(range.startDate.getTime() - 86400000)

    const accounts = await accountRepository.findAll(building.id)
    let openingTotal = 0n
    let closingTotal = 0n
    const accountDetails = []

    for (const acc of accounts) {
      const openBal = await accountRepository.calculateBalance(acc.id, dayBeforeStart)
      const closeBal = await accountRepository.calculateBalance(acc.id, range.endDate)
      openingTotal += openBal.balance
      closingTotal += closeBal.balance
      accountDetails.push({
        id: acc.id,
        title: acc.title,
        openingBalance: openBal.balance,
        closingBalance: closeBal.balance
      })
    }

    const [unitPaymentsAgg, miscIncomeAgg, expensesAgg, unpaidExpensesAgg, expensesByCat, incomeByCat] = await Promise.all([
      prisma.transaction.aggregate({
        where: {
          buildingId: building.id,
          type: 'INCOME',
          sourceType: 'UNIT_PAYMENT',
          status: 'POSTED',
          deletedAt: null,
          paidAt: { gte: range.startDate, lte: range.endDate }
        },
        _sum: { amount: true }
      }),
      prisma.transaction.aggregate({
        where: {
          buildingId: building.id,
          type: 'INCOME',
          sourceType: 'MISC_INCOME',
          status: 'POSTED',
          deletedAt: null,
          paidAt: { gte: range.startDate, lte: range.endDate }
        },
        _sum: { amount: true }
      }),
      prisma.transaction.aggregate({
        where: {
          buildingId: building.id,
          type: 'EXPENSE',
          status: 'POSTED',
          deletedAt: null,
          paidAt: { gte: range.startDate, lte: range.endDate }
        },
        _sum: { amount: true }
      }),
      prisma.transaction.aggregate({
        where: {
          buildingId: building.id,
          type: 'EXPENSE',
          status: 'UNPAID',
          deletedAt: null,
          occurredAt: { gte: range.startDate, lte: range.endDate }
        },
        _sum: { amount: true },
        _count: { id: true }
      }),
      prisma.transaction.groupBy({
        by: ['categoryId'],
        where: {
          buildingId: building.id,
          type: 'EXPENSE',
          status: 'POSTED',
          deletedAt: null,
          paidAt: { gte: range.startDate, lte: range.endDate }
        },
        _sum: { amount: true }
      }),
      prisma.transaction.groupBy({
        by: ['categoryId'],
        where: {
          buildingId: building.id,
          type: 'INCOME',
          status: 'POSTED',
          deletedAt: null,
          paidAt: { gte: range.startDate, lte: range.endDate }
        },
        _sum: { amount: true }
      })
    ])

    const categories = await prisma.financialCategory.findMany({
      where: { buildingId: building.id },
      select: { id: true, name: true, type: true, code: true }
    })
    const catMap = Object.fromEntries(categories.map((c) => [c.id, c]))

    const unitPaymentsTotal = BigInt(unitPaymentsAgg._sum.amount || 0n)
    const miscIncomeTotal = BigInt(miscIncomeAgg._sum.amount || 0n)
    const totalIncome = unitPaymentsTotal + miscIncomeTotal
    const totalExpense = BigInt(expensesAgg._sum.amount || 0n)

    return {
      year: Number(year),
      month: Number(month),
      title: range.title,
      startDate: range.startDate,
      endDate: range.endDate,
      openingBalance: openingTotal,
      closingBalance: closingTotal,
      unitPaymentsTotal,
      miscIncomeTotal,
      totalIncome,
      totalExpense,
      netPeriodBalance: totalIncome - totalExpense,
      unpaidExpensesCount: unpaidExpensesAgg._count.id,
      unpaidExpensesTotal: BigInt(unpaidExpensesAgg._sum.amount || 0n),
      accounts: accountDetails,
      expensesByCategory: expensesByCat.map((g) => ({
        categoryId: g.categoryId,
        categoryName: catMap[g.categoryId]?.name || 'Ø¨Ø¯ÙˆÙ† Ø¯Ø³ØªÙ‡â€ŒØ¨Ù†Ø¯ÛŒ',
        amount: BigInt(g._sum.amount || 0n)
      })),
      incomesByCategory: incomeByCat.map((g) => ({
        categoryId: g.categoryId,
        categoryName: catMap[g.categoryId]?.name || 'Ø¨Ø¯ÙˆÙ† Ø¯Ø³ØªÙ‡â€ŒØ¨Ù†Ø¯ÛŒ',
        amount: BigInt(g._sum.amount || 0n)
      }))
    }
  },

  /**
   * Ú¯Ø²Ø§Ø±Ø´ Ø¨Ø¯Ù‡Ú©Ø§Ø±Ø§Ù† Ùˆ Ø¨Ø³ØªØ§Ù†Ú©Ø§Ø±Ø§Ù† ØªÙ…Ø§Ù… ÙˆØ§Ø­Ø¯Ù‡Ø§ (Ú©Ù„ÛŒ Ùˆ ØªÙÚ©ÛŒÚ© Ù…Ø§Ù„Ú©/Ø³Ø§Ú©Ù†)
   */
  async getUnitsBalanceReport() {
    const building = await getPrimaryBuildingOrThrow()
    const units = await prisma.unit.findMany({
      where: { buildingId: building.id, deletedAt: null },
      orderBy: [{ floor: 'asc' }, { unitNumber: 'asc' }],
      include: {
        parties: {
          where: { endDate: null, isActive: true },
          include: { person: { select: { id: true, fullName: true, phone: true } } }
        }
      }
    })

    const rows = []
    for (const u of units) {
      const summary = await chargeService.getUnitBalanceSummary(u.id)
      const owner = u.parties.find((p) => p.role === 'OWNER')?.person || null
      const resident = u.parties.find((p) => p.role === 'RESIDENT' || p.role === 'TENANT')?.person || null
      rows.push({
        unitId: u.id,
        unitNumber: u.unitNumber,
        floor: u.floor,
        status: u.status,
        owner,
        resident,
        ...summary
      })
    }
    return rows
  }
}
