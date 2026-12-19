import prisma from '../utils/prisma.js'
import { accountRepository } from '../repositories/account.repository.js'
import { categoryRepository } from '../repositories/category.repository.js'
import { transactionRepository } from '../repositories/transaction.repository.js'
import { getPrimaryBuildingOrThrow, resolveOpenPeriodForDate } from './context.service.js'
import { nextDocumentNumber } from '../utils/sequence.js'
import { writeAuditLog } from '../utils/audit.js'
import { AppError } from '../utils/errors.js'
import { toJalaliParts } from '../../shared/utils/jalali.js'

export const transactionService = {
  /**
   * ثبت هزینه ساختمان (پیشنویس، پرداخت‌نشده یا پرداخت‌شده)
   * تاریخ وقوع و تاریخ پرداخت کاملاً تفکیک‌پذیرند.
   * هزینه‌های پرداخت‌نشده (UNPAID) موجودی حساب را کاهش نمی‌دهند.
   */
  async createExpense(payload) {
    return prisma.$transaction(async (tx) => {
      const building = await getPrimaryBuildingOrThrow(tx)
      const status = payload.status || 'POSTED'
      if (!['DRAFT', 'UNPAID', 'POSTED'].includes(status)) {
        throw new AppError('INVALID_STATUS', 'وضعیت هزینه نامعتبر است.', 400)
      }

      const category = await categoryRepository.findById(payload.categoryId, tx)
      if (!category || category.buildingId !== building.id || category.type !== 'EXPENSE') {
        throw new AppError('CATEGORY_NOT_FOUND', 'دسته‌بندی هزینه معتبر نیست.', 404)
      }

      const effectiveDate = status === 'POSTED' ? (payload.paidAt || payload.occurredAt) : payload.occurredAt
      const period = await resolveOpenPeriodForDate(building.id, effectiveDate, payload.fiscalPeriodId, tx)

      if (status === 'POSTED') {
        if (!payload.accountId) {
          throw new AppError('ACCOUNT_REQUIRED', 'برای هزینه پرداخت‌شده انتخاب حساب پرداخت‌کننده الزامی است.', 400)
        }
        const account = await accountRepository.findById(payload.accountId, tx)
        if (!account || account.buildingId !== building.id) {
          throw new AppError('ACCOUNT_NOT_FOUND', 'حساب پرداخت‌کننده یافت نشد.', 404)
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
        summary: `ثبت هزینه «${created.title}» (${txNumber})`,
        afterData: { amount: created.amount, status, categoryId: category.id }
      })

      return transactionRepository.findById(created.id, tx)
    })
  },

  /**
   * تسویه یک هزینه پرداخت‌نشده (UNPAID) یا قطعی کردن پیش‌نویس (DRAFT)
   */
  async markExpensePaid(id, { accountId, paidAt, paymentMethod, trackingNumber }) {
    return prisma.$transaction(async (tx) => {
      const existing = await transactionRepository.findById(id, tx)
      if (!existing || existing.type !== 'EXPENSE') {
        throw new AppError('EXPENSE_NOT_FOUND', 'هزینه مورد نظر یافت نشد.', 404)
      }
      if (!['UNPAID', 'DRAFT'].includes(existing.status)) {
        throw new AppError('INVALID_STATUS', 'فقط هزینه‌های پرداخت‌نشده یا پیش‌نویس قابل پرداخت هستند.', 422)
      }

      const account = await accountRepository.findById(accountId, tx)
      if (!account || account.buildingId !== existing.buildingId) {
        throw new AppError('ACCOUNT_NOT_FOUND', 'حساب پرداخت‌کننده یافت نشد.', 404)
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
        summary: `پرداخت هزینه ${existing.transactionNumber}`,
        afterData: { accountId, paidAt }
      })

      return transactionRepository.findById(id, tx)
    })
  },

  /**
   * ثبت سایر درآمدهای ساختمان (اجاره مشاعات، جریمه دیرکرد، متفرقه، ...)
   * پرداخت واحدها هرگز از این متد ثبت نمی‌شوند تا احتساب دوبل رخ ندهد.
   */
  async createMiscIncome(payload) {
    return prisma.$transaction(async (tx) => {
      const building = await getPrimaryBuildingOrThrow(tx)
      const category = await categoryRepository.findById(payload.categoryId, tx)
      if (!category || category.buildingId !== building.id || category.type !== 'INCOME') {
        throw new AppError('CATEGORY_NOT_FOUND', 'دسته‌بندی درآمد معتبر نیست.', 404)
      }
      if (category.code === 'INC_UNIT_CHARGE') {
        throw new AppError(
          'USE_PAYMENTS_MODULE',
          'پرداخت شارژ واحدها باید فقط از بخش «پرداختی‌ها» ثبت شود تا از ثبت دوبل درآمد جلوگیری گردد.',
          422
        )
      }

      const status = payload.status === 'DRAFT' ? 'DRAFT' : 'POSTED'
      const paidDate = payload.paidAt || payload.occurredAt
      const period = await resolveOpenPeriodForDate(building.id, paidDate, payload.fiscalPeriodId, tx)

      if (status === 'POSTED') {
        if (!payload.accountId) {
          throw new AppError('ACCOUNT_REQUIRED', 'انتخاب حساب مقصد الزامی است.', 400)
        }
        const account = await accountRepository.findById(payload.accountId, tx)
        if (!account || account.buildingId !== building.id) {
          throw new AppError('ACCOUNT_NOT_FOUND', 'حساب مقصد یافت نشد.', 404)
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
        summary: `ثبت درآمد متفرقه «${created.title}» (${txNumber})`,
        afterData: { amount: created.amount, status, categoryId: category.id }
      })

      return transactionRepository.findById(created.id, tx)
    })
  },

  /**
   * انتقال بین دو حساب (نه درآمد است و نه هزینه)
   */
  async createTransfer({ fromAccountId, toAccountId, amount, occurredAt, trackingNumber, description }) {
    return prisma.$transaction(async (tx) => {
      if (fromAccountId === toAccountId) {
        throw new AppError('SAME_ACCOUNT_TRANSFER', 'حساب مبدأ و مقصد نمی‌توانند یکسان باشند.', 400)
      }

      const building = await getPrimaryBuildingOrThrow(tx)
      const [fromAcc, toAcc] = await Promise.all([
        accountRepository.findById(fromAccountId, tx),
        accountRepository.findById(toAccountId, tx)
      ])
      if (!fromAcc || !toAcc || fromAcc.buildingId !== building.id || toAcc.buildingId !== building.id) {
        throw new AppError('ACCOUNT_NOT_FOUND', 'یکی از حساب‌های مبدأ یا مقصد یافت نشد.', 404)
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
          title: `انتقال از ${fromAcc.title} به ${toAcc.title}`,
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
        summary: `انتقال بین حساب از ${fromAcc.title} به ${toAcc.title} (${txNumber})`,
        afterData: { fromAccountId, toAccountId, amount }
      })

      return transactionRepository.findById(created.id, tx)
    })
  },

  /**
   * ابطال تراکنش در دوره مالی باز (جلوگیری از برگشت دوبل — هیچ سند معکوس هم‌زمان ثبت نمی‌شود)
   */
  async voidTransaction(id, reason) {
    return prisma.$transaction(async (tx) => {
      const existing = await transactionRepository.findById(id, tx)
      if (!existing) throw new AppError('TRANSACTION_NOT_FOUND', 'تراکنش یافت نشد.', 404)
      if (existing.status === 'VOIDED') {
        throw new AppError('ALREADY_VOIDED', 'این تراکنش قبلاً ابطال شده است.', 409)
      }
      if (existing.fiscalPeriod.status === 'CLOSED') {
        throw new AppError(
          'PERIOD_CLOSED',
          'این تراکنش متعلق به دوره بسته‌شده است و مستقیماً ابطال نمی‌شود. از «عملیات اصلاحی» در دوره باز استفاده کنید.',
          409
        )
      }

      // آزادسازی تمام تخصیص‌های فعال متصل به این تراکنش
      await tx.paymentAllocation.updateMany({
        where: { transactionId: id, status: 'ACTIVE' },
        data: { status: 'VOIDED', voidedAt: new Date() }
      })

      const voided = await tx.transaction.update({
        where: { id },
        data: {
          status: 'VOIDED',
          voidedAt: new Date(),
          voidReason: reason || 'ابطال توسط مدیر ساختمان'
        }
      })

      await writeAuditLog(tx, {
        entityType: 'Transaction',
        entityId: id,
        action: 'VOID',
        summary: `ابطال تراکنش ${existing.transactionNumber}: ${voided.voidReason}`,
        beforeData: { status: existing.status, amount: existing.amount },
        afterData: { status: 'VOIDED', voidReason: voided.voidReason }
      })

      return transactionRepository.findById(id, tx)
    })
  },

  /**
   * عملیات اصلاحی (Adjustment) — ویژه اصلاح تراکنش‌های دوره بسته‌شده یا تعدیل موجودی حساب
   */
  async createAdjustment({ direction, amount, occurredAt, accountId = null, unitId = null, payerRole = null, affectsAccountBalance = true, correctsTransactionId = null, title, description }) {
    return prisma.$transaction(async (tx) => {
      const building = await getPrimaryBuildingOrThrow(tx)
      const period = await resolveOpenPeriodForDate(building.id, occurredAt, null, tx)

      if (affectsAccountBalance && !accountId) {
        throw new AppError('ACCOUNT_REQUIRED', 'برای اصلاح مؤثر بر موجودی حساب، انتخاب حساب الزامی است.', 400)
      }

      if (accountId) {
        const account = await accountRepository.findById(accountId, tx)
        if (!account || account.buildingId !== building.id) {
          throw new AppError('ACCOUNT_NOT_FOUND', 'حساب یافت نشد.', 404)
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
        summary: `ثبت عملیات اصلاحی ${txNumber}: ${title}`,
        afterData: { direction, amount, correctsTransactionId, affectsAccountBalance }
      })

      return transactionRepository.findById(created.id, tx)
    })
  },

  /**
   * حذف امن فقط برای پیش‌نویس (تراکنش قطعی هرگز حذف فیزیکی یا منطقی نمی‌شود)
   */
  async deleteDraft(id) {
    return prisma.$transaction(async (tx) => {
      const existing = await transactionRepository.findById(id, tx)
      if (!existing) throw new AppError('TRANSACTION_NOT_FOUND', 'تراکنش یافت نشد.', 404)
      if (existing.status !== 'DRAFT') {
        throw new AppError(
          'CANNOT_DELETE_NON_DRAFT',
          'فقط پیش‌نویس‌ها قابل حذف هستند. برای تراکنش قطعی از ابطال استفاده کنید.',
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
        summary: `حذف پیش‌نویس ${existing.transactionNumber}`
      })
      return { deleted: true }
    })
  }
}
