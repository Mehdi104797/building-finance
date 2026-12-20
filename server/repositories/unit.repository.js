import prisma from '../utils/prisma.js'

export const unitRepository = {
  async findMany({ buildingId, search = '', status = null, floor = null, page = 1, pageSize = 50 }, client = prisma) {
    const where = {
      buildingId,
      deletedAt: null,
      ...(status ? { status } : {}),
      ...(floor !== null && floor !== undefined && floor !== '' ? { floor: Number(floor) } : {}),
      ...(search
        ? {
            OR: [
              { unitNumber: { contains: search, mode: 'insensitive' } },
              { ownerName: { contains: search, mode: 'insensitive' } },
              { ownerPhone: { contains: search, mode: 'insensitive' } },
              { residentName: { contains: search, mode: 'insensitive' } },
              { residentPhone: { contains: search, mode: 'insensitive' } },
              { description: { contains: search, mode: 'insensitive' } }
            ]
          }
        : {})
    }

    const [items, total] = await Promise.all([
      client.unit.findMany({
        where,
        orderBy: [{ floor: 'asc' }, { unitNumber: 'asc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          parties: {
            where: { endDate: null, isActive: true },
            include: { person: { select: { id: true, fullName: true, phone: true } } },
            orderBy: [{ role: 'asc' }, { isPrimary: 'desc' }]
          },
          bankCards: {
            where: { deletedAt: null },
            orderBy: [{ partyType: 'asc' }, { isDefault: 'desc' }, { createdAt: 'asc' }]
          }
        }
      }),
      client.unit.count({ where })
    ])

    return { items, total }
  },

  async findAllActive(buildingId, client = prisma) {
    return client.unit.findMany({
      where: { buildingId, deletedAt: null, isActive: true },
      orderBy: [{ floor: 'asc' }, { unitNumber: 'asc' }]
    })
  },

  async findById(id, client = prisma) {
    return client.unit.findFirst({
      where: { id, deletedAt: null },
      include: {
        parties: {
          include: { person: true },
          orderBy: [{ endDate: 'asc' }, { startDate: 'desc' }]
        },
        bankCards: {
          where: { deletedAt: null },
          orderBy: [{ partyType: 'asc' }, { isDefault: 'desc' }, { createdAt: 'asc' }]
        }
      }
    })
  },

  async findByNumber(buildingId, unitNumber, client = prisma) {
    return client.unit.findFirst({
      where: { buildingId, unitNumber, deletedAt: null }
    })
  },

  async create(data, client = prisma) {
    return client.unit.create({ data })
  },

  async update(id, data, client = prisma) {
    return client.unit.update({ where: { id }, data })
  },

  async softDelete(id, client = prisma) {
    return client.unit.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false }
    })
  },

  async countFinancialLinks(unitId, client = prisma) {
    const [txCount, chargeCount] = await Promise.all([
      client.transaction.count({ where: { unitId, deletedAt: null } }),
      client.unitCharge.count({ where: { unitId, deletedAt: null } })
    ])
    return { txCount, chargeCount }
  },

  async addParty(data, client = prisma) {
    return client.unitParty.create({
      data,
      include: { person: true, unit: true }
    })
  },

  async findPartyById(id, client = prisma) {
    return client.unitParty.findUnique({ where: { id }, include: { person: true, unit: true } })
  },

  async updateParty(id, data, client = prisma) {
    return client.unitParty.update({
      where: { id },
      data,
      include: { person: true }
    })
  }
}
