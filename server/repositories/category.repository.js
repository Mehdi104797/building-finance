import prisma from '../utils/prisma.js'

export const categoryRepository = {
  async findAll({ buildingId, type = null }, client = prisma) {
    return client.financialCategory.findMany({
      where: {
        buildingId,
        deletedAt: null,
        ...(type ? { type } : {})
      },
      orderBy: [{ type: 'asc' }, { sortOrder: 'asc' }, { name: 'asc' }]
    })
  },

  async findById(id, client = prisma) {
    return client.financialCategory.findFirst({
      where: { id, deletedAt: null }
    })
  },

  async findByCode(buildingId, code, client = prisma) {
    return client.financialCategory.findFirst({
      where: { buildingId, code, deletedAt: null }
    })
  },

  async create(data, client = prisma) {
    return client.financialCategory.create({ data })
  },

  async update(id, data, client = prisma) {
    return client.financialCategory.update({ where: { id }, data })
  }
}
