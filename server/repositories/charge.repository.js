import prisma from '../utils/prisma.js'

export const chargeRepository = {
  async findMany({
    unitId = null,
    fiscalPeriodId = null,
    responsiblePartyType = null,
    chargeType = null,
    status = 'ACTIVE',
    page = 1,
    pageSize = 100
  }, client = prisma) {
    const where = {
      deletedAt: null,
      ...(unitId ? { unitId } : {}),
      ...(fiscalPeriodId ? { fiscalPeriodId } : {}),
      ...(responsiblePartyType ? { responsiblePartyType } : {}),
      ...(chargeType ? { chargeType } : {}),
      ...(status ? { status } : {})
    }

    const [items, total] = await Promise.all([
      client.unitCharge.findMany({
        where,
        orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          unit: { select: { id: true, unitNumber: true, floor: true } },
          fiscalPeriod: { select: { id: true, title: true, year: true, month: true, status: true } },
          allocations: {
            where: { status: 'ACTIVE' },
            select: { id: true, allocatedAmount: true, transactionId: true }
          }
        }
      }),
      client.unitCharge.count({ where })
    ])

    return { items, total }
  },

  async findOpenChargesForUnit(unitId, responsiblePartyType = null, client = prisma) {
    const charges = await client.unitCharge.findMany({
      where: {
        unitId,
        status: 'ACTIVE',
        deletedAt: null,
        ...(responsiblePartyType ? { responsiblePartyType } : {})
      },
      orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }],
      include: {
        fiscalPeriod: { select: { id: true, title: true, year: true, month: true } },
        allocations: {
          where: { status: 'ACTIVE' },
          select: { allocatedAmount: true }
        }
      }
    })

    return charges
      .map((c) => {
        const allocated = c.allocations.reduce((acc, a) => acc + BigInt(a.allocatedAmount), 0n)
        const remaining = BigInt(c.amount) - allocated
        return { ...c, allocatedAmount: allocated, remainingAmount: remaining }
      })
      .filter((c) => c.remainingAmount > 0n)
  },

  async findById(id, client = prisma) {
    return client.unitCharge.findFirst({
      where: { id, deletedAt: null },
      include: {
        unit: true,
        fiscalPeriod: true,
        allocations: {
          where: { status: 'ACTIVE' },
          include: {
            transaction: { select: { id: true, transactionNumber: true, paidAt: true, amount: true } }
          }
        }
      }
    })
  },

  async create(data, client = prisma) {
    return client.unitCharge.create({ data })
  },

  async update(id, data, client = prisma) {
    return client.unitCharge.update({ where: { id }, data })
  }
}
