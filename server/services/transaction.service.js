import prisma from '../utils/prisma.js'
import { accountRepository } from '../repositories/account.repository.js'
import { categoryRepository } from '../repositories/category.repository.js'
import { transactionRepository } from '../repositories/transaction.repository.js'
import { getPrimaryBuildingOrThrow, resolveOpenPeriodForDate } from './context.service.js'
import { nextDocumentNumber } from '../utils/sequence.js'
import { writeAuditLog } from '../utils/audit.js'
import { AppError } from '../utils/errors.js'
import { toJalaliParts } from '#shared/utils/jalali.js'

export const transactionService = {
  /**
   * Ø«Ø¨Øª Ù‡Ø²ÛŒÙ†Ù‡ Ø³Ø§Ø®ØªÙ…Ø§Ù† (Ù¾ÛŒØ´Ù†ÙˆÛŒØ³ØŒ Ù¾Ø±Ø¯Ø§Ø®Øªâ€ŒÙ†Ø´Ø¯Ù‡ ÛŒØ§ Ù¾Ø±Ø¯Ø§Ø®Øªâ€ŒØ´Ø¯Ù‡)
   * ØªØ§Ø±ÛŒØ® ÙˆÙ‚ÙˆØ¹ Ùˆ ØªØ§Ø±ÛŒØ® Ù¾Ø±Ø¯Ø§Ø®Øª Ú©Ø§Ù…Ù„Ø§Ù‹ ØªÙÚ©ÛŒÚ©â€ŒÙ¾Ø°ÛŒØ±Ù†Ø¯.
   * Ù‡Ø²ÛŒÙ†Ù‡â€ŒÙ‡Ø§ÛŒ Ù¾Ø±Ø¯Ø§Ø®Øªâ€ŒÙ†Ø´Ø¯Ù‡ (UNPAID) Ù…ÙˆØ¬ÙˆØ¯ÛŒ Ø­Ø³Ø§Ø¨ Ø±Ø§ Ú©Ø§Ù‡Ø´ Ù†Ù…ÛŒâ€ŒØ¯Ù‡Ù†Ø¯.
   */
  async createExpense(payload) {
    return prisma.$transaction(async (tx) => {
      const building = await getPrimaryBuildingOrThrow(tx)
      const status = payload.status || 'POSTED'
      if (!['DRAFT', 'UNPAID', 'POSTED'].includes(status)) {
        throw new AppError('INVALID_STATUS', 'ÙˆØ¶Ø¹ÛŒØª Ù‡Ø²ÛŒÙ†Ù‡ Ù†Ø§Ù…Ø¹ØªØ¨Ø± Ø§Ø³Øª.', 400)
      }

      const category = await categoryRepository.findById(payload.categoryId, tx)
      if (!category || category.buildingId !== building.id || category.type !== 'EXPENSE') {
        throw new AppError('CATEGORY_NOT_FOUND', 'Ø¯Ø³ØªÙ‡â€ŒØ¨Ù†Ø¯ÛŒ Ù‡Ø²ÛŒÙ†Ù‡ Ù…Ø¹ØªØ¨Ø± Ù†ÛŒØ³Øª.', 404)
      }

      const effectiveDate = status === 'POSTED' ? (payload.paidAt || payload.occurredAt) : payload.occurredAt
      const period = await resolveOpenPeriodForDate(building.id, effectiveDate, payload.fiscalPeriodId, tx)

      if (status === 'POSTED') {
        if (!payload.accountId) {
          throw new AppError('ACCOUNT_REQUIRED', 'Ø¨Ø±Ø§ÛŒ Ù‡Ø²ÛŒÙ†Ù‡ Ù¾Ø±Ø¯Ø§Ø®Øªâ€ŒØ´Ø¯Ù‡ Ø§Ù†ØªØ®Ø§Ø¨ Ø­Ø³Ø§Ø¨ Ù¾Ø±Ø¯Ø§Ø®Øªâ€ŒÚ©Ù†Ù†Ø¯Ù‡ Ø§Ù„Ø²Ø§Ù…ÛŒ Ø§Ø³Øª.', 400)
        }
        const account = await accountRepository.findById(payload.accountId, tx)
        if (!account || account.buildingId !== building.id) {
          throw new AppError('ACCOUNT_NOT_FOUND', 'Ø­Ø³Ø§Ø¨ Ù¾Ø±Ø¯Ø§Ø®Øªâ€ŒÚ©Ù†Ù†Ø¯Ù‡ ÛŒØ§ÙØª Ù†Ø´Ø¯.', 404)
        }
      }

      const j = toJalaliParts(payload.occurredAt)
      const txNumber = await nextDocumentNumber(tx, 'EXP', j.jy)

      const created = await tx.transaction.create({
        data: {
          buildingId: building.id,
          transactionNumber: txNumber,
          type: 'EXPENSE',
          sourceType: 'BUILDING_EXPENSE',
          direction: 'OUT',
          status,
          amount: payload.amount,
          affectsAccountBalance: true,
          occurredAt: payload.occurredAt,
          paidAt: status === 'POSTED' ? (payload.paidAt || payload.occurredAt) : null,
          postedAt: status === 'POSTED' ? new Date() : null,
          fiscalPeriodId: period.id,
          accountId: payload.accountId || null,
          categoryId: category.id,
          personId: payload.personId || null,
          counterpartyName: payload.counterpartyName || null,
          paymentMethod: payload.paymentMethod || null,
          trackingNumber: payload.trackingNumber || null,
          maintenanceTaskId: payload.maintenanceTaskId || null,
          title: payload.title,
          description: payload.description || null
        }
      })

      await writeAuditLog(tx, {
        entityType: 'Transaction',
        entityId: created.id,
        action: status === 'POSTED' ? 'POST' : 'CREATE',
        summary: `Ø«Ø¨Øª Ù‡Ø²ÛŒÙ†Ù‡ Â«${created.title}Â» (${txNumber})`,
        afterData: { amount: created.amount, status, categoryId: category.id }
      })

      return transactionRepository.findById(created.id, tx)
    })
  },

  /**
   * ØªØ³ÙˆÛŒÙ‡ ÛŒÚ© Ù‡Ø²ÛŒÙ†Ù‡ Ù¾Ø±Ø¯Ø§Ø®Øªâ€ŒÙ†Ø´Ø¯Ù‡ (UNPAID) ÛŒØ§ Ù‚Ø·Ø¹ÛŒ Ú©Ø±Ø¯Ù† Ù¾ÛŒØ´â€ŒÙ†ÙˆÛŒØ³ (DRAFT)
   */
  async markExpensePaid(id, { accountId, paidAt, paymentMethod, trackingNumber }) {
    return prisma.$transaction(async (tx) => {
      const existing = await transactionRepository.findById(id, tx)
      if (!existing || existing.type !== 'EXPENSE') {
        throw new AppError('EXPENSE_NOT_FOUND', 'Ù‡Ø²ÛŒÙ†Ù‡ Ù…ÙˆØ±Ø¯ Ù†Ø¸Ø± ÛŒØ§ÙØª Ù†Ø´Ø¯.', 404)
      }
      if (!['UNPAID', 'DRAFT'].includes(existing.status)) {
        throw new AppError('INVALID_STATUS', 'ÙÙ‚Ø· Ù‡Ø²ÛŒÙ†Ù‡â€ŒÙ‡Ø§ÛŒ Ù¾Ø±Ø¯Ø§Ø®Øªâ€ŒÙ†Ø´Ø¯Ù‡ ÛŒØ§ Ù¾ÛŒØ´â€ŒÙ†ÙˆÛŒØ³ Ù‚Ø§Ø¨Ù„ Ù¾Ø±Ø¯Ø§Ø®Øª Ù‡Ø³ØªÙ†Ø¯.', 422)
      }

      const account = await accountRepository.findById(accountId, tx)
      if (!account || account.buildingId !== existing.buildingId) {
        throw new AppError('ACCOUNT_NOT_FOUND', 'Ø­Ø³Ø§Ø¨ Ù¾Ø±Ø¯Ø§Ø®Øªâ€ŒÚ©Ù†Ù†Ø¯Ù‡ ÛŒØ§ÙØª Ù†Ø´Ø¯.', 404)
      }

      const period = await resolveOpenPeriodForDate(existing.buildingId, paidAt, null, tx)

      await tx.transaction.update({
        where: { id },
        data: {
          status: 'POSTED',
          accountId,
          paidAt,
          fiscalPeriodId: period.id,
          paymentMethod: paymentMethod || existing.paymentMethod,
          trackingNumber: trackingNumber ?? existing.trackingNumber,
          postedAt: new Date()
        }
      })

      await writeAuditLog(tx, {
        entityType: 'Transaction',
        entityId: id,
        action: 'POST',
        summary: `Ù¾Ø±Ø¯Ø§Ø®Øª Ù‡Ø²ÛŒÙ†Ù‡ ${existing.transactionNumber}`,
        afterData: { accountId, paidAt }
      })

      return transactionRepository.findById(id, tx)
    })
  },

  /**
   * Ø«Ø¨Øª Ø³Ø§ÛŒØ± Ø¯Ø±Ø¢Ù…Ø¯Ù‡Ø§ÛŒ Ø³Ø§Ø®ØªÙ…Ø§Ù† (Ø§Ø¬Ø§Ø±Ù‡ Ù…Ø´Ø§Ø¹Ø§ØªØŒ Ø¬Ø±ÛŒÙ…Ù‡ Ø¯ÛŒØ±Ú©Ø±Ø¯ØŒ Ù…ØªÙØ±Ù‚Ù‡ØŒ ...)
   * Ù¾Ø±Ø¯Ø§Ø®Øª ÙˆØ§Ø­Ø¯Ù‡Ø§ Ù‡Ø±Ú¯Ø² Ø§Ø² Ø§ÛŒÙ† Ù…ØªØ¯ Ø«Ø¨Øª Ù†Ù…ÛŒâ€ŒØ´ÙˆÙ†Ø¯ ØªØ§ Ø§Ø­ØªØ³Ø§Ø¨ Ø¯ÙˆØ¨Ù„ Ø±Ø® Ù†Ø¯Ù‡Ø¯.
   */
  async createMiscIncome(payload) {
    return prisma.$transaction(async (tx) => {
      const building = await getPrimaryBuildingOrThrow(tx)
      const category = await categoryRepository.findById(payload.categoryId, tx)
      if (!category || category.buildingId !== building.id || category.type !== 'INCOME') {
        throw new AppError('CATEGORY_NOT_FOUND', 'Ø¯Ø³ØªÙ‡â€ŒØ¨Ù†Ø¯ÛŒ Ø¯Ø±Ø¢Ù…Ø¯ Ù…Ø¹ØªØ¨Ø± Ù†ÛŒØ³Øª.', 404)
      }
      if (category.code === 'INC_UNIT_CHARGE') {
        throw new AppError(
          'USE_PAYMENTS_MODULE',
          'Ù¾Ø±Ø¯Ø§Ø®Øª Ø´Ø§Ø±Ú˜ ÙˆØ§Ø­Ø¯Ù‡Ø§ Ø¨Ø§ÛŒØ¯ ÙÙ‚Ø· Ø§Ø² Ø¨Ø®Ø´ Â«Ù¾Ø±Ø¯Ø§Ø®ØªÛŒâ€ŒÙ‡Ø§Â» Ø«Ø¨Øª Ø´ÙˆØ¯ ØªØ§ Ø§Ø² Ø«Ø¨Øª Ø¯ÙˆØ¨Ù„ Ø¯Ø±Ø¢Ù…Ø¯ Ø¬Ù„ÙˆÚ¯ÛŒØ±ÛŒ Ú¯Ø±Ø¯Ø¯.',
          422
        )
      }

      const status = payload.status === 'DRAFT' ? 'DRAFT' : 'POSTED'
      const paidDate = payload.paidAt || payload.occurredAt
      const period = await resolveOpenPeriodForDate(building.id, paidDate, payload.fiscalPeriodId, tx)

      if (status === 'POSTED') {
        if (!payload.accountId) {
          throw new AppError('ACCOUNT_REQUIRED', 'Ø§Ù†ØªØ®Ø§Ø¨ Ø­Ø³Ø§Ø¨ Ù…Ù‚ØµØ¯ Ø§Ù„Ø²Ø§Ù…ÛŒ Ø§Ø³Øª.', 400)
        }
        const account = await accountRepository.findById(payload.accountId, tx)
        if (!account || account.buildingId !== building.id) {
          throw new AppError('ACCOUNT_NOT_FOUND', 'Ø­Ø³Ø§Ø¨ Ù…Ù‚ØµØ¯ ÛŒØ§ÙØª Ù†Ø´Ø¯.', 404)
        }
      }

      const j = toJalaliParts(paidDate)
      const txNumber = await nextDocumentNumber(tx, 'INC', j.jy)

      const created = await tx.transaction.create({
        data: {
          buildingId: building.id,
          transactionNumber: txNumber,
          type: 'INCOME',
          sourceType: 'MISC_INCOME',
          direction: 'IN',
          status,
          amount: payload.amount,
          affectsAccountBalance: true,
          occurredAt: payload.occurredAt || paidDate,
          paidAt: status === 'POSTED' ? paidDate : null,
          postedAt: status === 'POSTED' ? new Date() : null,
          fiscalPeriodId: period.id,
          accountId: payload.accountId || null,
          categoryId: category.id,
          unitId: payload.unitId || null,
          personId: payload.personId || null,
          counterpartyName: payload.counterpartyName || null,
          paymentMethod: payload.paymentMethod || 'BANK_TRANSFER',
          trackingNumber: payload.trackingNumber || null,
          title: payload.title,
          description: payload.description || null
        }
      })

      await writeAuditLog(tx, {
        entityType: 'Transaction',
        entityId: created.id,
        action: status === 'POSTED' ? 'POST' : 'CREATE',
        summary: `Ø«Ø¨Øª Ø¯Ø±Ø¢Ù…Ø¯ Ù…ØªÙØ±Ù‚Ù‡ Â«${created.title}Â» (${txNumber})`,
        afterData: { amount: created.amount, status, categoryId: category.id }
      })

      return transactionRepository.findById(created.id, tx)
    })
  },

  /**
   * Ø§Ù†ØªÙ‚Ø§Ù„ Ø¨ÛŒÙ† Ø¯Ùˆ Ø­Ø³Ø§Ø¨ (Ù†Ù‡ Ø¯Ø±Ø¢Ù…Ø¯ Ø§Ø³Øª Ùˆ Ù†Ù‡ Ù‡Ø²ÛŒÙ†Ù‡)
   */
  async createTransfer({ fromAccountId, toAccountId, amount, occurredAt, trackingNumber, description }) {
    return prisma.$transaction(async (tx) => {
      if (fromAccountId === toAccountId) {
        throw new AppError('SAME_ACCOUNT_TRANSFER', 'Ø­Ø³Ø§Ø¨ Ù…Ø¨Ø¯Ø£ Ùˆ Ù…Ù‚ØµØ¯ Ù†Ù…ÛŒâ€ŒØªÙˆØ§Ù†Ù†Ø¯ ÛŒÚ©Ø³Ø§Ù† Ø¨Ø§Ø´Ù†Ø¯.', 400)
      }

      const building = await getPrimaryBuildingOrThrow(tx)
      const [fromAcc, toAcc] = await Promise.all([
        accountRepository.findById(fromAccountId, tx),
        accountRepository.findById(toAccountId, tx)
      ])
      if (!fromAcc || !toAcc || fromAcc.buildingId !== building.id || toAcc.buildingId !== building.id) {
        throw new AppError('ACCOUNT_NOT_FOUND', 'ÛŒÚ©ÛŒ Ø§Ø² Ø­Ø³Ø§Ø¨â€ŒÙ‡Ø§ÛŒ Ù…Ø¨Ø¯Ø£ ÛŒØ§ Ù…Ù‚ØµØ¯ ÛŒØ§ÙØª Ù†Ø´Ø¯.', 404)
      }

      const period = await resolveOpenPeriodForDate(building.id, occurredAt, null, tx)
      const j = toJalaliParts(occurredAt)
      const txNumber = await nextDocumentNumber(tx, 'TRF', j.jy)

      const created = await tx.transaction.create({
        data: {
          buildingId: building.id,
          transactionNumber: txNumber,
          type: 'TRANSFER',
          sourceType: 'INTERNAL_TRANSFER',
          direction: 'NEUTRAL',
          status: 'POSTED',
          amount,
          affectsAccountBalance: true,
          occurredAt,
          paidAt: occurredAt,
          postedAt: new Date(),
          fiscalPeriodId: period.id,
          trackingNumber: trackingNumber || null,
          title: `Ø§Ù†ØªÙ‚Ø§Ù„ Ø§Ø² ${fromAcc.title} Ø¨Ù‡ ${toAcc.title}`,
          description: description || null,
          transfer: {
            create: {
              fromAccountId,
              toAccountId,
              amount,
              description: description || null
            }
          }
        }
      })

      await writeAuditLog(tx, {
        entityType: 'Transaction',
        entityId: created.id,
        action: 'TRANSFER',
        summary: `Ø§Ù†ØªÙ‚Ø§Ù„ Ø¨ÛŒÙ† Ø­Ø³Ø§Ø¨ Ø§Ø² ${fromAcc.title} Ø¨Ù‡ ${toAcc.title} (${txNumber})`,
        afterData: { fromAccountId, toAccountId, amount }
      })

      return transactionRepository.findById(created.id, tx)
    })
  },

  /**
   * Ø§Ø¨Ø·Ø§Ù„ ØªØ±Ø§Ú©Ù†Ø´ Ø¯Ø± Ø¯ÙˆØ±Ù‡ Ù…Ø§Ù„ÛŒ Ø¨Ø§Ø² (Ø¬Ù„ÙˆÚ¯ÛŒØ±ÛŒ Ø§Ø² Ø¨Ø±Ú¯Ø´Øª Ø¯ÙˆØ¨Ù„ â€” Ù‡ÛŒÚ† Ø³Ù†Ø¯ Ù…Ø¹Ú©ÙˆØ³ Ù‡Ù…â€ŒØ²Ù…Ø§Ù† Ø«Ø¨Øª Ù†Ù…ÛŒâ€ŒØ´ÙˆØ¯)
   */
  async voidTransaction(id, reason) {
    return prisma.$transaction(async (tx) => {
      const existing = await transactionRepository.findById(id, tx)
      if (!existing) throw new AppError('TRANSACTION_NOT_FOUND', 'ØªØ±Ø§Ú©Ù†Ø´ ÛŒØ§ÙØª Ù†Ø´Ø¯.', 404)
      if (existing.status === 'VOIDED') {
        throw new AppError('ALREADY_VOIDED', 'Ø§ÛŒÙ† ØªØ±Ø§Ú©Ù†Ø´ Ù‚Ø¨Ù„Ø§Ù‹ Ø§Ø¨Ø·Ø§Ù„ Ø´Ø¯Ù‡ Ø§Ø³Øª.', 409)
      }
      if (existing.fiscalPeriod.status === 'CLOSED') {
        throw new AppError(
          'PERIOD_CLOSED',
          'Ø§ÛŒÙ† ØªØ±Ø§Ú©Ù†Ø´ Ù…ØªØ¹Ù„Ù‚ Ø¨Ù‡ Ø¯ÙˆØ±Ù‡ Ø¨Ø³ØªÙ‡â€ŒØ´Ø¯Ù‡ Ø§Ø³Øª Ùˆ Ù…Ø³ØªÙ‚ÛŒÙ…Ø§Ù‹ Ø§Ø¨Ø·Ø§Ù„ Ù†Ù…ÛŒâ€ŒØ´ÙˆØ¯. Ø§Ø² Â«Ø¹Ù…Ù„ÛŒØ§Øª Ø§ØµÙ„Ø§Ø­ÛŒÂ» Ø¯Ø± Ø¯ÙˆØ±Ù‡ Ø¨Ø§Ø² Ø§Ø³ØªÙØ§Ø¯Ù‡ Ú©Ù†ÛŒØ¯.',
          409
        )
      }

      // Ø¢Ø²Ø§Ø¯Ø³Ø§Ø²ÛŒ ØªÙ…Ø§Ù… ØªØ®ØµÛŒØµâ€ŒÙ‡Ø§ÛŒ ÙØ¹Ø§Ù„ Ù…ØªØµÙ„ Ø¨Ù‡ Ø§ÛŒÙ† ØªØ±Ø§Ú©Ù†Ø´
      await tx.paymentAllocation.updateMany({
        where: { transactionId: id, status: 'ACTIVE' },
        data: { status: 'VOIDED', voidedAt: new Date() }
      })

      const voided = await tx.transaction.update({
        where: { id },
        data: {
          status: 'VOIDED',
          voidedAt: new Date(),
          voidReason: reason || 'Ø§Ø¨Ø·Ø§Ù„ ØªÙˆØ³Ø· Ù…Ø¯ÛŒØ± Ø³Ø§Ø®ØªÙ…Ø§Ù†'
        }
      })

      await writeAuditLog(tx, {
        entityType: 'Transaction',
        entityId: id,
        action: 'VOID',
        summary: `Ø§Ø¨Ø·Ø§Ù„ ØªØ±Ø§Ú©Ù†Ø´ ${existing.transactionNumber}: ${voided.voidReason}`,
        beforeData: { status: existing.status, amount: existing.amount },
        afterData: { status: 'VOIDED', voidReason: voided.voidReason }
      })

      return transactionRepository.findById(id, tx)
    })
  },

  /**
   * Ø¹Ù…Ù„ÛŒØ§Øª Ø§ØµÙ„Ø§Ø­ÛŒ (Adjustment) â€” ÙˆÛŒÚ˜Ù‡ Ø§ØµÙ„Ø§Ø­ ØªØ±Ø§Ú©Ù†Ø´â€ŒÙ‡Ø§ÛŒ Ø¯ÙˆØ±Ù‡ Ø¨Ø³ØªÙ‡â€ŒØ´Ø¯Ù‡ ÛŒØ§ ØªØ¹Ø¯ÛŒÙ„ Ù…ÙˆØ¬ÙˆØ¯ÛŒ Ø­Ø³Ø§Ø¨
   */
  async createAdjustment({ direction, amount, occurredAt, accountId = null, unitId = null, payerRole = null, affectsAccountBalance = true, correctsTransactionId = null, title, description }) {
    return prisma.$transaction(async (tx) => {
      const building = await getPrimaryBuildingOrThrow(tx)
      const period = await resolveOpenPeriodForDate(building.id, occurredAt, null, tx)

      if (affectsAccountBalance && !accountId) {
        throw new AppError('ACCOUNT_REQUIRED', 'Ø¨Ø±Ø§ÛŒ Ø§ØµÙ„Ø§Ø­ Ù…Ø¤Ø«Ø± Ø¨Ø± Ù…ÙˆØ¬ÙˆØ¯ÛŒ Ø­Ø³Ø§Ø¨ØŒ Ø§Ù†ØªØ®Ø§Ø¨ Ø­Ø³Ø§Ø¨ Ø§Ù„Ø²Ø§Ù…ÛŒ Ø§Ø³Øª.', 400)
      }

      if (accountId) {
        const account = await accountRepository.findById(accountId, tx)
        if (!account || account.buildingId !== building.id) {
          throw new AppError('ACCOUNT_NOT_FOUND', 'Ø­Ø³Ø§Ø¨ ÛŒØ§ÙØª Ù†Ø´Ø¯.', 404)
        }
      }

      const j = toJalaliParts(occurredAt)
      const txNumber = await nextDocumentNumber(tx, 'ADJ', j.jy)

      const created = await tx.transaction.create({
        data: {
          buildingId: building.id,
          transactionNumber: txNumber,
          type: 'ADJUSTMENT',
          sourceType: 'MANUAL_ADJUSTMENT',
          direction,
          status: 'POSTED',
          amount,
          affectsAccountBalance,
          occurredAt,
          paidAt: occurredAt,
          postedAt: new Date(),
          fiscalPeriodId: period.id,
          accountId: accountId || null,
          unitId: unitId || null,
          payerRole: payerRole || null,
          correctsTransactionId: correctsTransactionId || null,
          title,
          description: description || null
        }
      })

      await writeAuditLog(tx, {
        entityType: 'Transaction',
        entityId: created.id,
        action: 'ADJUSTMENT',
        summary: `Ø«Ø¨Øª Ø¹Ù…Ù„ÛŒØ§Øª Ø§ØµÙ„Ø§Ø­ÛŒ ${txNumber}: ${title}`,
        afterData: { direction, amount, correctsTransactionId, affectsAccountBalance }
      })

      return transactionRepository.findById(created.id, tx)
    })
  },

  /**
   * Ø­Ø°Ù Ø§Ù…Ù† ÙÙ‚Ø· Ø¨Ø±Ø§ÛŒ Ù¾ÛŒØ´â€ŒÙ†ÙˆÛŒØ³ (ØªØ±Ø§Ú©Ù†Ø´ Ù‚Ø·Ø¹ÛŒ Ù‡Ø±Ú¯Ø² Ø­Ø°Ù ÙÛŒØ²ÛŒÚ©ÛŒ ÛŒØ§ Ù…Ù†Ø·Ù‚ÛŒ Ù†Ù…ÛŒâ€ŒØ´ÙˆØ¯)
   */
  async deleteDraft(id) {
    return prisma.$transaction(async (tx) => {
      const existing = await transactionRepository.findById(id, tx)
      if (!existing) throw new AppError('TRANSACTION_NOT_FOUND', 'ØªØ±Ø§Ú©Ù†Ø´ ÛŒØ§ÙØª Ù†Ø´Ø¯.', 404)
      if (existing.status !== 'DRAFT') {
        throw new AppError(
          'CANNOT_DELETE_NON_DRAFT',
          'ÙÙ‚Ø· Ù¾ÛŒØ´â€ŒÙ†ÙˆÛŒØ³â€ŒÙ‡Ø§ Ù‚Ø§Ø¨Ù„ Ø­Ø°Ù Ù‡Ø³ØªÙ†Ø¯. Ø¨Ø±Ø§ÛŒ ØªØ±Ø§Ú©Ù†Ø´ Ù‚Ø·Ø¹ÛŒ Ø§Ø² Ø§Ø¨Ø·Ø§Ù„ Ø§Ø³ØªÙØ§Ø¯Ù‡ Ú©Ù†ÛŒØ¯.',
          409
        )
      }
      await tx.transaction.update({
        where: { id },
        data: { deletedAt: new Date() }
      })
      await writeAuditLog(tx, {
        entityType: 'Transaction',
        entityId: id,
        action: 'DELETE_SOFT',
        summary: `Ø­Ø°Ù Ù¾ÛŒØ´â€ŒÙ†ÙˆÛŒØ³ ${existing.transactionNumber}`
      })
      return { deleted: true }
    })
  }
}
