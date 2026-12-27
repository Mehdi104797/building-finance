import prisma from '../utils/prisma.js'
import { getPrimaryBuildingOrThrow } from './context.service.js'
import { removeStorageFileSafe } from '../utils/storage.js'
import { writeAuditLog } from '../utils/audit.js'
import { AppError } from '../utils/errors.js'

export const RESET_SCOPES = {
  BANK_STATEMENTS: 'BANK_STATEMENTS',
  TRANSACTIONS: 'TRANSACTIONS',
  CARDS: 'CARDS',
  UNITS: 'UNITS',
  NOTES_MAINTENANCE: 'NOTES_MAINTENANCE',
  ALL_OPERATIONAL: 'ALL_OPERATIONAL'
}

export const dataResetService = {
  async getStats() {
    const building = await getPrimaryBuildingOrThrow()
    const [
      unitsCount,
      cardsCount,
      transactionsCount,
      receiptsCount,
      bankEntriesCount,
      notesCount,
      contactsCount,
      maintenanceCount
    ] = await Promise.all([
      prisma.unit.count({ where: { buildingId: building.id, deletedAt: null } }),
      prisma.unitBankCard.count({ where: { deletedAt: null } }),
      prisma.transaction.count({ where: { buildingId: building.id, deletedAt: null } }),
      prisma.receipt.count({ where: { buildingId: building.id, deletedAt: null } }),
      prisma.bankStatementEntry.count(),
      prisma.managementNote.count({ where: { buildingId: building.id, deletedAt: null } }),
      prisma.importantContact.count({ where: { buildingId: building.id, deletedAt: null } }),
      prisma.maintenanceTask.count({ where: { buildingId: building.id, deletedAt: null } })
    ])

    return {
      unitsCount,
      cardsCount,
      transactionsCount,
      receiptsCount,
      bankEntriesCount,
      notesCount,
      contactsCount,
      maintenanceCount
    }
  },

  async resetByScope({ scope, resetAccountBalances = false }) {
    if (!Object.values(RESET_SCOPES).includes(scope)) {
      throw new AppError('INVALID_SCOPE', 'محدوده حذف انتخاب‌شده معتبر نیست.', 400)
    }

    const building = await getPrimaryBuildingOrThrow()
    const protectedDocIds = [building.stampDocumentId, building.signatureDocumentId].filter(Boolean)
    const filesToCleanup = []

    const result = await prisma.$transaction(async (tx) => {
      const deleted = {}

      if (scope === RESET_SCOPES.BANK_STATEMENTS) {
        const bse = await tx.bankStatementEntry.deleteMany({})
        const imp = await tx.importBatch.deleteMany({})
        deleted.bankStatementEntries = bse.count
        deleted.importBatches = imp.count
      }

      if (scope === RESET_SCOPES.CARDS) {
        await tx.transaction.updateMany({
          where: { buildingId: building.id, personId: { not: null } },
          data: { personId: null }
        })
        const cards = await tx.unitBankCard.deleteMany({})
        const parties = await tx.unitParty.deleteMany({})
        const persons = await tx.person.deleteMany({})
        deleted.unitBankCards = cards.count
        deleted.unitParties = parties.count
        deleted.persons = persons.count
      }

      if (scope === RESET_SCOPES.NOTES_MAINTENANCE || scope === RESET_SCOPES.ALL_OPERATIONAL) {
        const items = await tx.noteChecklistItem.deleteMany({})
        const notes = await tx.managementNote.deleteMany({ where: { buildingId: building.id } })
        const contacts = await tx.importantContact.deleteMany({ where: { buildingId: building.id } })
        const maintDocs = await tx.maintenanceDocument.deleteMany({})
        const maint = await tx.maintenanceTask.deleteMany({ where: { buildingId: building.id } })
        deleted.notes = notes.count
        deleted.checklistItems = items.count
        deleted.contacts = contacts.count
        deleted.maintenanceTasks = maint.count
        deleted.maintenanceDocs = maintDocs.count
      }

      if (scope === RESET_SCOPES.TRANSACTIONS || scope === RESET_SCOPES.ALL_OPERATIONAL) {
        const alloc = await tx.paymentAllocation.deleteMany({})
        const trf = await tx.transactionTransfer.deleteMany({})
        const txDocs = await tx.transactionDocument.deleteMany({})
        const bse = await tx.bankStatementEntry.deleteMany({})
        await tx.receipt.updateMany({
          where: { buildingId: building.id, reissueOfReceiptId: { not: null } },
          data: { reissueOfReceiptId: null }
        })
        const rcpt = await tx.receipt.deleteMany({ where: { buildingId: building.id } })
        const chg = await tx.unitCharge.deleteMany({})
        const txs = await tx.transaction.deleteMany({ where: { buildingId: building.id } })
        const imp = await tx.importBatch.deleteMany({})
        await tx.documentSequence.deleteMany({})

        const maintLinkedDocIds = (await tx.maintenanceDocument.findMany({ select: { documentId: true } })).map((d) => d.documentId)
        const excludeIds = [...new Set([...protectedDocIds, ...maintLinkedDocIds])]
        const docsToRemove = await tx.document.findMany({
          where: excludeIds.length > 0 ? { id: { notIn: excludeIds } } : {},
          select: { id: true, relativePath: true }
        })
        for (const d of docsToRemove) filesToCleanup.push(d.relativePath)
        const docs = await tx.document.deleteMany({
          where: excludeIds.length > 0 ? { id: { notIn: excludeIds } } : {}
        })

        deleted.transactions = txs.count
        deleted.receipts = rcpt.count
        deleted.unitCharges = chg.count
        deleted.allocations = alloc.count
        deleted.transfers = trf.count
        deleted.transactionDocs = txDocs.count
        deleted.bankStatementEntries = bse.count
        deleted.documents = docs.count
        deleted.importBatches = imp.count
      }

      if (scope === RESET_SCOPES.UNITS || scope === RESET_SCOPES.ALL_OPERATIONAL) {
        if (scope === RESET_SCOPES.UNITS) {
          await tx.transaction.updateMany({ where: { buildingId: building.id, unitId: { not: null } }, data: { unitId: null } })
          await tx.transaction.updateMany({ where: { buildingId: building.id, personId: { not: null } }, data: { personId: null } })
          await tx.receipt.updateMany({ where: { buildingId: building.id, unitId: { not: null } }, data: { unitId: null } })
          await tx.bankStatementEntry.updateMany({ where: { unitId: { not: null } }, data: { unitId: null } })
          await tx.paymentAllocation.deleteMany({})
          await tx.unitCharge.deleteMany({})
        }
        const cards = await tx.unitBankCard.deleteMany({})
        const parties = await tx.unitParty.deleteMany({})
        const persons = await tx.person.deleteMany({})
        const units = await tx.unit.deleteMany({ where: { buildingId: building.id } })
        deleted.unitBankCards = cards.count
        deleted.unitParties = parties.count
        deleted.persons = persons.count
        deleted.units = units.count
      }

      if (scope === RESET_SCOPES.ALL_OPERATIONAL) {
        if (resetAccountBalances) {
          await tx.financialAccount.updateMany({
            where: { buildingId: building.id },
            data: { openingBalance: 0n }
          })
        }
        await tx.auditLog.deleteMany({})
        await tx.debtSnapshot.deleteMany({ where: { buildingId: building.id } })
        await tx.building.update({
          where: { id: building.id },
          data: { unitsCount: 0 }
        })
      }

      await writeAuditLog(tx, {
        entityType: 'System',
        entityId: building.id,
        action: 'DATA_RESET',
        summary: `پاک‌سازی داده‌ها با محدوده ${scope}`,
        afterData: deleted
      })

      return { scope, deleted }
    }, { timeout: 30000 })

    // حذف فایل‌های فیزیکی رسیدها و اسناد پاک‌شده از پوشه Storage
    for (const relPath of filesToCleanup) {
      await removeStorageFileSafe(relPath).catch(() => {})
    }

    return result
  }
}
