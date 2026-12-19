import prisma from '../utils/prisma.js'

export const periodRepository = {
  async findAll(buildingId, client = prisma) {
    return client.fiscalPeriod.findMany({
      where: { buildingId },
      orderBy: [{ year: 'desc' }, { month: 'desc' }],
      include: { closingReportDocument: true }
    })
  },

  async findById(id, client = prisma) {
    return client.fiscalPeriod.findUnique({
      where: { id },
      include: { closingReportDocument: true }
    })
  },

  async findByYearMonth(buildingId, year, month, client = prisma) {
    return client.fiscalPeriod.findUnique({
      where: {
        buildingId_year_month: { buildingId, year: Number(year), month: Number(month) }
      }
    })
  },

  async findByDate(buildingId, utcDate, client = prisma) {
    return client.fiscalPeriod.findFirst({
      where: {
        buildingId,
        startDate: { lte: utcDate },
        endDate: { gte: utcDate }
      }
    })
  },

  async create(data, client = prisma) {
    return client.fiscalPeriod.create({ data })
  },

  async update(id, data, client = prisma) {
    return client.fiscalPeriod.update({ where: { id }, data })
  }
}
