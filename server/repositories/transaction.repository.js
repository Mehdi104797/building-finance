import prisma from '../utils/prisma.js'

export const transactionRepository = {
  async findMany({
    buildingId,
    type = null,
    sourceType = null,
    status = null,
    fiscalPeriodId = null,
    fiscalPeriodIds = null,
    accountId = null,
    categoryId = null,
    unitId = null,
    personId = null,
    fromDate = null,
    toDate = null,
    missingReceipt = null,
    search = '',
    page = 1,
    pageSize = 30
  }, client = prisma) {
    const where = {
      buildingId,
      deletedAt: null,
      ...(type ? { type } : {}),
      ...(sourceType ? { sourceType } : {}),
      ...(status ? { status } : {}),
      ...(fiscalPeriodIds?.length
        ? { fiscalPeriodId: { in: fiscalPeriodIds } }
        : (fiscalPeriodId ? { fiscalPeriodId } : {})),
      ...(accountId ? { accountId } : {}),
      ...(categoryId ? { categoryId } : {}),
      ...(unitId ? { unitId } : {}),
      ...(personId ? { personId } : {}),
      ...(fromDate || toDate
        ? {
            occurredAt: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lte: toDate } : {})
            }
          }
        : {}),
      ...(missingReceipt === true ? { receipts: { none: { deletedAt: null } }, documents: { none: {} } } : {}),
      ...(search
        ? {
            OR: [
              { title: { contains: search, mode: 'insensitive' } },
              { transactionNumber: { contains: search, mode: 'insensitive' } },
              { trackingNumber: { contains: search, mode: 'insensitive' } },
              { counterpartyName: { contains: search, mode: 'insensitive' } },
              { description: { contains: search, mode: 'insensitive' } }
            ]
          }
        : {})
    }

    const [items, total] = await Promise.all([
      client.transaction.findMany({
        where,
        orderBy: [{ occurredAt: 'desc' }, { createdAt: 'desc' }],
        skip: (page - 1) * pageSize,
        take: pageSize,
        include: {
          account: { select: { id: true, title: true, type: true } },
          category: { select: { id: true, name: true, code: true, type: true } },
          unit: { select: { id: true, unitNumber: true, floor: true } },
          person: { select: { id: true, fullName: true } },
          fiscalPeriod: { select: { id: true, title: true, year: true, month: true, status: true } },
          transfer: {
            include: {
              fromAccount: { select: { id: true, title: true } },
              toAccount: { select: { id: true, title: true } }
            }
          },
          allocations: {
            where: { status: 'ACTIVE' },
            include: {
              unitCharge: {
                select: {
                  id: true,
                  chargeType: true,
                  responsiblePartyType: true,
                  amount: true,
                  fiscalPeriod: { select: { title: true, year: true, month: true } }
                }
              }
            }
          },
          receipts: {
            where: { deletedAt: null },
            select: { id: true, receiptNumber: true, type: true, issuedAt: true }
          },
          documents: {
            include: {
              document: {
                select: { id: true, originalName: true, mimeType: true, category: true }
              }
            }
          }
        }
      }),
      client.transaction.count({ where })
    ])

    return { items, total }
  },

  async findById(id, client = prisma) {
    return client.transaction.findFirst({
      where: { id, deletedAt: null },
      include: {
        account: true,
        category: true,
        unit: true,
        person: true,
        fiscalPeriod: true,
        maintenanceTask: { select: { id: true, title: true, status: true } },
        transfer: {
          include: {
            fromAccount: true,
            toAccount: true
          }
        },
        allocations: {
          include: {
            unitCharge: {
              include: { fiscalPeriod: { select: { id: true, title: true, year: true, month: true } } }
            }
          },
          orderBy: { createdAt: 'asc' }
        },
        receipts: {
          where: { deletedAt: null },
          include: {
            fileDocument: true,
            pdfDocument: true,
            pngDocument: true
          }
        },
        documents: {
          include: { document: true }
        },
        correctsTransaction: { select: { id: true, transactionNumber: true, status: true, amount: true } },
        correctedBy: { select: { id: true, transactionNumber: true, status: true, amount: true } }
      }
    })
  },

  async create(data, client = prisma) {
    return client.transaction.create({ data })
  },

  async update(id, data, client = prisma) {
    return client.transaction.update({ where: { id }, data })
  }
}
