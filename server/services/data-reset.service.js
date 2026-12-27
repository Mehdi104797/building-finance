import prisma from '../utils/prisma.js'
import { getPrimaryBuildingOrThrow } from './context.service.js'
import { removeStorageFileSafe } from '../utils/storage.js'
import { writeAuditLog } from '../utils/audit.js'
import { AppError } from '../utils/errors.js'

export const RESET_SCOPES = {
  BANK_STATEMENTS: 'BANK_STATEMENTS',
  PAYMENTS_ONLY: 'PAYMENTS_ONLY',
  EXPENSES_ONLY: 'EXPENSES_ONLY',
  INCOMES_ONLY: 'INCOMES_ONLY',
  RECEIPTS_ONLY: 'RECEIPTS_ONLY',
  UNIT_CARDS_ONLY: 'UNIT_CARDS_ONLY',
  EXPENSE_PAYEES_ONLY: 'EXPENSE_PAYEES_ONLY',
  UNITS_ONLY: 'UNITS_ONLY',
  DEBTS_ONLY: 'DEBTS_ONLY',
  NOTES_ONLY: 'NOTES_ONLY',
  CONTACTS_ONLY: 'CONTACTS_ONLY',
  ALL_OPERATIONAL: 'ALL_OPERATIONAL'
}

async function deleteTransactionsSubset(tx, buildingId, txWhere, protectedDocIds, filesToCleanup) {
  const rows = await tx.transaction.findMany({
    where: { buildingId, ...txWhere },
    select: { id: true }
  })
  const txIds = rows.map((r) => r.id)
  if (txIds.length === 0) return { transactions: 0 }

  const alloc = await tx.paymentAllocation.deleteMany({ where: { transactionId: { in: txIds } } })
  const trf = await tx.transactionTransfer.deleteMany({ where: { transactionId: { in: txIds } } })
  const txDocs = await tx.transactionDocument.findMany({
    where: { transactionId: { in: txIds } },
    select: { documentId: true }
  })
  await tx.transactionDocument.deleteMany({ where: { transactionId: { in: txIds } } })
  await tx.bankStatementEntry.updateMany({
    where: { transactionId: { in: txIds } },
    data: { transactionId: null }
  })
  await tx.receipt.updateMany({
    where: { transactionId: { in: txIds }, reissueOfReceiptId: { not: null } },
    data: { reissueOfReceiptId: null }
  })
  const rcpt = await tx.receipt.deleteMany({ where: { transactionId: { in: txIds } } })
  const deletedTxs = await tx.transaction.deleteMany({ where: { id: { in: txIds } } })

  // حذف اسناد یتیم‌شده (که به هیچ تراکنش/رسید دیگری وصل نیستند و مهر/امضا نیستند)
  const candidateDocIds = [...new Set(txDocs.map((d) => d.documentId))].filter((id) => !protectedDocIds.includes(id))
  if (candidateDocIds.length > 0) {
    const [stillLinkedTx, stillLinkedMaint, stillLinkedRcpt] = await Promise.all([
      tx.transactionDocument.findMany({ where: { documentId: { in: candidateDocIds } }, select: { documentId: true } }),
      tx.maintenanceDocument.findMany({ where: { documentId: { in: candidateDocIds } }, select: { documentId: true } }),
      tx.receipt.findMany({
        where: {
          OR: [
            { fileDocumentId: { in: candidateDocIds } },
            { pdfDocumentId: { in: candidateDocIds } },
            { pngDocumentId: { in: candidateDocIds } }
          ]
        },
        select: { fileDocumentId: true, pdfDocumentId: true, pngDocumentId: true }
      })
    ])
    const usedIds = new Set([
      ...stillLinkedTx.map((x) => x.documentId),
      ...stillLinkedMaint.map((x) => x.documentId),
      ...stillLinkedRcpt.flatMap((x) => [x.fileDocumentId, x.pdfDocumentId, x.pngDocumentId].filter(Boolean))
    ])
    const orphanIds = candidateDocIds.filter((id) => !usedIds.has(id))
    if (orphanIds.length > 0) {
      const orphans = await tx.document.findMany({
        where: { id: { in: orphanIds } },
        select: { relativePath: true }
      })
      for (const d of orphans) filesToCleanup.push(d.relativePath)
      await tx.document.deleteMany({ where: { id: { in: orphanIds } } })
    }
  }

  return {
    transactions: deletedTxs.count,
    receipts: rcpt.count,
    allocations: alloc.count,
    transfers: trf.count
  }
}

export const dataResetService = {
  async getStats() {
    const building = await getPrimaryBuildingOrThrow()
    const [
      unitsCount,
      unitCardsCount,
      expensePayeesCount,
      paymentsCount,
      expensesCount,
      incomesCount,
      receiptsCount,
      bankEntriesCount,
      debtsCount,
      notesCount,
      contactsCount
    ] = await Promise.all([
      prisma.unit.count({ where: { buildingId: building.id, deletedAt: null } }),
      prisma.unitBankCard.count({ where: { deletedAt: null } }),
      prisma.expensePayee.count({ where: { buildingId: building.id, deletedAt: null } }),
      prisma.transaction.count({ where: { buildingId: building.id, sourceType: 'UNIT_PAYMENT', deletedAt: null } }),
      prisma.transaction.count({ where: { buildingId: building.id, type: 'EXPENSE', deletedAt: null } }),
      prisma.transaction.count({ where: { buildingId: building.id, sourceType: 'MISC_INCOME', deletedAt: null } }),
      prisma.receipt.count({ where: { buildingId: building.id, deletedAt: null } }),
      prisma.bankStatementEntry.count(),
      prisma.unitDebtRecord.count(),
      prisma.managementNote.count({ where: { buildingId: building.id, deletedAt: null } }),
      prisma.importantContact.count({ where: { buildingId: building.id, deletedAt: null } })
    ])

    return {
      unitsCount,
      unitCardsCount,
      expensePayeesCount,
      paymentsCount,
      expensesCount,
      incomesCount,
      receiptsCount,
      bankEntriesCount,
      debtsCount,
      notesCount,
      contactsCount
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
      let deleted = {}

      if (scope === RESET_SCOPES.BANK_STATEMENTS) {
        const bse = await tx.bankStatementEntry.deleteMany({})
        const imp = await tx.importBatch.deleteMany({})
        deleted = { bankStatementEntries: bse.count, importBatches: imp.count }
      } else if (scope === RESET_SCOPES.PAYMENTS_ONLY) {
        deleted = await deleteTransactionsSubset(tx, building.id, { sourceType: 'UNIT_PAYMENT' }, protectedDocIds, filesToCleanup)
      } else if (scope === RESET_SCOPES.EXPENSES_ONLY) {
        deleted = await deleteTransactionsSubset(tx, building.id, { type: 'EXPENSE' }, protectedDocIds, filesToCleanup)
      } else if (scope === RESET_SCOPES.INCOMES_ONLY) {
        deleted = await deleteTransactionsSubset(tx, building.id, { sourceType: 'MISC_INCOME' }, protectedDocIds, filesToCleanup)
      } else if (scope === RESET_SCOPES.RECEIPTS_ONLY) {
        await tx.transactionDocument.deleteMany({})
        await tx.receipt.updateMany({
          where: { buildingId: building.id, reissueOfReceiptId: { not: null } },
          data: { reissueOfReceiptId: null }
        })
        const rcpt = await tx.receipt.deleteMany({ where: { buildingId: building.id } })
        const maintLinkedDocIds = (await tx.maintenanceDocument.findMany({ select: { documentId: true } })).map((d) => d.documentId)
        const excludeIds = [...new Set([...protectedDocIds, ...maintLinkedDocIds])]
        const docsToRemove = await tx.document.findMany({
          where: excludeIds.length > 0 ? { id: { notIn: excludeIds } } : {},
          select: { relativePath: true }
        })
        for (const d of docsToRemove) filesToCleanup.push(d.relativePath)
        const docs = await tx.document.deleteMany({
          where: excludeIds.length > 0 ? { id: { notIn: excludeIds } } : {}
        })
        deleted = { receipts: rcpt.count, documents: docs.count }
      } else if (scope === RESET_SCOPES.UNIT_CARDS_ONLY) {
        const cards = await tx.unitBankCard.deleteMany({})
        deleted = { unitBankCards: cards.count }
      } else if (scope === RESET_SCOPES.EXPENSE_PAYEES_ONLY) {
        await tx.transaction.updateMany({
          where: { buildingId: building.id, expensePayeeId: { not: null } },
          data: { expensePayeeId: null }
        })
        const payees = await tx.expensePayee.deleteMany({ where: { buildingId: building.id } })
        deleted = { expensePayees: payees.count }
      } else if (scope === RESET_SCOPES.UNITS_ONLY) {
        await tx.transaction.updateMany({ where: { buildingId: building.id, unitId: { not: null } }, data: { unitId: null } })
        await tx.transaction.updateMany({ where: { buildingId: building.id, personId: { not: null } }, data: { personId: null } })
        await tx.receipt.updateMany({ where: { buildingId: building.id, unitId: { not: null } }, data: { unitId: null } })
        await tx.bankStatementEntry.updateMany({ where: { unitId: { not: null } }, data: { unitId: null } })
        await tx.unitDebtRecord.updateMany({ where: { unitId: { not: null } }, data: { unitId: null } })
        await tx.paymentAllocation.deleteMany({})
        await tx.unitCharge.deleteMany({})
        await tx.unitBankCard.deleteMany({})
        await tx.unitParty.deleteMany({})
        await tx.person.deleteMany({})
        const units = await tx.unit.deleteMany({ where: { buildingId: building.id } })
        await tx.building.update({ where: { id: building.id }, data: { unitsCount: 0 } })
        deleted = { units: units.count }
      } else if (scope === RESET_SCOPES.DEBTS_ONLY) {
        const snaps = await tx.debtSnapshot.deleteMany({ where: { buildingId: building.id } })
        deleted = { debtSnapshots: snaps.count }
      } else if (scope === RESET_SCOPES.NOTES_ONLY) {
        const items = await tx.noteChecklistItem.deleteMany({})
        const notes = await tx.managementNote.deleteMany({ where: { buildingId: building.id } })
        deleted = { notes: notes.count, checklistItems: items.count }
      } else if (scope === RESET_SCOPES.CONTACTS_ONLY) {
        const contacts = await tx.importantContact.deleteMany({ where: { buildingId: building.id } })
        deleted = { contacts: contacts.count }
      } else if (scope === RESET_SCOPES.ALL_OPERATIONAL) {
        await tx.noteChecklistItem.deleteMany({})
        await tx.managementNote.deleteMany({ where: { buildingId: building.id } })
        await tx.importantContact.deleteMany({ where: { buildingId: building.id } })
        await tx.maintenanceDocument.deleteMany({})
        await tx.maintenanceTask.deleteMany({ where: { buildingId: building.id } })
        await tx.paymentAllocation.deleteMany({})
        await tx.transactionTransfer.deleteMany({})
        await tx.transactionDocument.deleteMany({})
        await tx.bankStatementEntry.deleteMany({})
        await tx.receipt.updateMany({
          where: { buildingId: building.id, reissueOfReceiptId: { not: null } },
          data: { reissueOfReceiptId: null }
        })
        const rcpt = await tx.receipt.deleteMany({ where: { buildingId: building.id } })
        await tx.unitCharge.deleteMany({})
        const txs = await tx.transaction.deleteMany({ where: { buildingId: building.id } })
        await tx.importBatch.deleteMany({})
        await tx.documentSequence.deleteMany({})
        const docsToRemove = await tx.document.findMany({
          where: protectedDocIds.length > 0 ? { id: { notIn: protectedDocIds } } : {},
          select: { relativePath: true }
        })
        for (const d of docsToRemove) filesToCleanup.push(d.relativePath)
        await tx.document.deleteMany({
          where: protectedDocIds.length > 0 ? { id: { notIn: protectedDocIds } } : {}
        })
        await tx.debtSnapshot.deleteMany({ where: { buildingId: building.id } })
        await tx.unitBankCard.deleteMany({})
        await tx.unitParty.deleteMany({})
        await tx.person.deleteMany({})
        await tx.expensePayee.deleteMany({ where: { buildingId: building.id } })
        const units = await tx.unit.deleteMany({ where: { buildingId: building.id } })
        if (resetAccountBalances) {
          await tx.financialAccount.updateMany({
            where: { buildingId: building.id },
            data: { openingBalance: 0n }
          })
        }
        await tx.auditLog.deleteMany({})
        await tx.building.update({ where: { id: building.id }, data: { unitsCount: 0 } })
        deleted = { transactions: txs.count, receipts: rcpt.count, units: units.count }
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

    for (const relPath of filesToCleanup) {
      await removeStorageFileSafe(relPath).catch(() => {})
    }

    return result
  }
}
