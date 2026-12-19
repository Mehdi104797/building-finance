import prisma from '../utils/prisma.js'

export const personRepository = {
  async findMany({ search = '', page = 1, pageSize = 50 }, client = prisma) {
    const where = {
      deletedAt: null,
      ...(search
        ? {
            OR: [
              { fullName: { contains: search, mode: 'insensitive' } },
              { phone: { contains: search, mode: 'insensitive' } },
              { description: { contains: search, mode: 'insensitive' } }
            ]
          }
        : {})
    }

    const [items, total] = await Promise.all([
      client.person.findMany({
        where,
        orderBy: { fullName: 'asc' },
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          unitParties: {
            where: { endDate: null, isActive: true },
            include: { unit: { select: { id: true, unitNumber: true, floor: true } } }
          }
        }
      }),
      client.person.count({ where })
    ])

    return { items, total }
  },

  async findById(id, client = prisma) {
    return client.person.findFirst({
      where: { id, deletedAt: null },
      include: {
        unitParties: {
          include: { unit: true },
          orderBy: [{ endDate: 'asc' }, { startDate: 'desc' }]
        }
      }
    })
  },

  async create(data, client = prisma) {
    return client.person.create({ data })
  },

  async update(id, data, client = prisma) {
    return client.person.update({ where: { id }, data })
  },

  async softDelete(id, client = prisma) {
    return client.person.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false }
    })
  }
}
