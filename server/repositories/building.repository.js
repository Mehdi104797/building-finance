import prisma from '../utils/prisma.js'

export const buildingRepository = {
  async findPrimary(client = prisma) {
    return client.building.findFirst({
      where: { deletedAt: null },
      orderBy: { createdAt: 'asc' },
      include: {
        stampDocument: true,
        signatureDocument: true
      }
    })
  },

  async findById(id, client = prisma) {
    return client.building.findFirst({
      where: { id, deletedAt: null },
      include: {
        stampDocument: true,
        signatureDocument: true
      }
    })
  },

  async update(id, data, client = prisma) {
    return client.building.update({
      where: { id },
      data,
      include: {
        stampDocument: true,
        signatureDocument: true
      }
    })
  }
}
