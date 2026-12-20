import prisma from '../utils/prisma.js'

export const unitCardRepository = {
  async findMany({ buildingId, unitId = null, partyType = null, search = '' }, client = prisma) {
    const where = {
      deletedAt: null,
      unit: { buildingId, deletedAt: null },
      ...(unitId ? { unitId } : {}),
      ...(partyType ? { partyType } : {}),
      ...(search
        ? {
            OR: [
              { holderName: { contains: search, mode: 'insensitive' } },
              { cardNumber: { contains: search.replace(/[^\d]/g, '') || search } },
              { bankName: { contains: search, mode: 'insensitive' } },
              { unit: { unitNumber: { contains: search, mode: 'insensitive' } } },
              { unit: { ownerName: { contains: search, mode: 'insensitive' } } },
              { unit: { residentName: { contains: search, mode: 'insensitive' } } }
            ]
          }
        : {})
    }

    return client.unitBankCard.findMany({
      where,
      include: {
        unit: {
          select: {
            id: true,
            unitNumber: true,
            floor: true,
            ownerName: true,
            ownerPhone: true,
            residentName: true,
            residentPhone: true
          }
        }
      },
      orderBy: [
        { unit: { floor: 'asc' } },
        { unit: { unitNumber: 'asc' } },
        { partyType: 'asc' },
        { isDefault: 'desc' },
        { createdAt: 'asc' }
      ]
    })
  },

  async findById(id, client = prisma) {
    return client.unitBankCard.findFirst({
      where: { id, deletedAt: null },
      include: { unit: true }
    })
  },

  async create(data, client = prisma) {
    return client.unitBankCard.create({
      data,
      include: { unit: { select: { id: true, unitNumber: true, floor: true } } }
    })
  },

  async update(id, data, client = prisma) {
    return client.unitBankCard.update({
      where: { id },
      data,
      include: { unit: { select: { id: true, unitNumber: true, floor: true } } }
    })
  },

  async clearDefaultForUnitParty(unitId, partyType, excludeId = null, client = prisma) {
    return client.unitBankCard.updateMany({
      where: {
        unitId,
        partyType,
        deletedAt: null,
        isDefault: true,
        ...(excludeId ? { id: { not: excludeId } } : {})
      },
      data: { isDefault: false }
    })
  },

  async softDelete(id, client = prisma) {
    return client.unitBankCard.update({
      where: { id },
      data: { deletedAt: new Date(), isActive: false, isDefault: false }
    })
  }
}
