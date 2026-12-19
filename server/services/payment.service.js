import prisma from '../utils/prisma.js'
import { unitRepository } from '../repositories/unit.repository.js'
import { accountRepository } from '../repositories/account.repository.js'
import { categoryRepository } from '../repositories/category.repository.js'
import { chargeRepository } from '../repositories/charge.repository.js'
import { transactionRepository } from '../repositories/transaction.repository.js'
import { getPrimaryBuildingOrThrow, resolveOpenPeriodForDate } from './context.service.js'
import { nextDocumentNumber } from '../utils/sequence.js'
import { writeAuditLog } from '../utils/audit.js'
import { AppError } from '../utils/errors.js'
import { toJalaliParts } from '../../shared/utils/jalali.js'

/**
 * پیش‌محاسبه تخصیص FIFO (بدون تغییر دیتابیس) برای نمایش پیش‌نمایش و امکان ویرایش قبل از ثبت نهایی
 */
export async function computeFifoAllocations(unitId, paymentAmountBigInt, payerRole = null, client = prisma) {
  const openCharges = await chargeRepository.findOpenChargesForUnit(unitId, payerRole, client)
  let remainingPayment = BigInt(paymentAmountBigInt)
  const plan = []

  for (const ch of openCharges) {
    if (remainingPayment <= 0n) break
    const take = remainingPayment >= ch.remainingAmount ? ch.remainingAmount : remainingPayment
    plan.push({
      unitChargeId: ch.id,
      fiscalPeriodTitle: ch.fiscalPeriod.title,
      chargeType: ch.chargeType,
      responsiblePartyType: ch.responsiblePartyType,
      chargeAmount: ch.amount,
      remainingBefore: ch.remainingAmount,
      allocatedAmount: take
    })
    remainingPayment -= take
  }

  return {
    allocations: plan,
    allocatedTotal: BigInt(paymentAmountBigInt) - remainingPayment,
    unallocatedRemainder: remainingPayment
  }
}

export const paymentService = {
  /**
   * ثبت پرداخت واحد درون یک Prisma Transaction اتمیک
   * - تراکنش INCOME با sourceType = 'UNIT_PAYMENT' ایجاد می‌شود (هیچ ثبت دوبل در درآمدها رخ نمی‌دهد).
   * - اگر allocationMode = 'FIFO' و allocations خالی باشد، به صورت خودکار به قدیمی‌ترین بدهی‌ها تخصیص می‌یابد.
   * - اگر مبلغ پرداخت بیشتر از بدهی باشد، مازاد به عنوان بستانکاری تخصیص‌نیافته واحد حفظ می‌شود.
   */
  async createPayment(payload) {
    return prisma.$transaction(async (tx) => {
      const building = await getPrimaryBuildingOrThrow(tx)
      const unit = await unitRepository.findById(payload.unitId, tx)
      if (!unit || unit.buildingId !== building.id) {
        throw new AppError('UNIT_NOT_FOUND', 'واحد مورد نظر یافت نشد.', 404)
      }

      const status = payload.status === 'DRAFT' ? 'DRAFT' : 'POSTED'
      const paidDate = payload.paidAt || payload.occurredAt
      const period = await resolveOpenPeriodForDate(building.id, paidDate, payload.fiscalPeriodId, tx)

      if (status === 'POSTED') {
        if (!payload.accountId) {
          throw new AppError('ACCOUNT_REQUIRED', 'برای ثبت قطعی پرداخت، انتخاب حساب مقصد الزامی است.', 400)
        }
        const account = await accountRepository.findById(payload.accountId, tx)
        if (!account || account.buildingId !== building.id) {
          throw new AppError('ACCOUNT_NOT_FOUND', 'حساب مقصد یافت نشد.', 404)
        }
      }

      // دسته‌بندی سیستمی «شارژ دریافتی واحدها»
      let chargeCategory = await categoryRepository.findByCode(building.id, 'INC_UNIT_CHARGE', tx)
      if (!chargeCategory) {
        chargeCategory = await categoryRepository.create(
          {
            buildingId: building.id,
            name: 'شارژ دریافتی واحدها',
            code: 'INC_UNIT_CHARGE',
            type: 'INCOME',
            isSystem: true,
            sortOrder: 1
          },
          tx
        )
      }

      const j = toJalaliParts(paidDate)
      const txNumber = await nextDocumentNumber(tx, 'PAY', j.jy)

      const paymentTx = await tx.transaction.create({
        data: {
          buildingId: building.id,
          transactionNumber: txNumber,
          type: 'INCOME',
          sourceType: 'UNIT_PAYMENT',
          direction: 'IN',
          status,
          amount: payload.amount,
          affectsAccountBalance: true,
          occurredAt: payload.occurredAt || paidDate,
          paidAt: status === 'POSTED' ? paidDate : null,
          postedAt: status === 'POSTED' ? new Date() : null,
          fiscalPeriodId: period.id,
          accountId: payload.accountId || null,
          categoryId: chargeCategory.id,
          unitId: unit.id,
          personId: payload.personId || null,
          payerRole: payload.payerRole || 'RESIDENT',
          paymentMethod: payload.paymentMethod || 'BANK_TRANSFER',
          trackingNumber: payload.trackingNumber || null,
          title: payload.title || `پرداخت شارژ واحد ${unit.unitNumber} (${period.title})`,
          description: payload.description || null
        }
      })

      // تخصیص پرداخت فقط برای تراکنش‌های قطعی POSTED
      let allocationPlan = []
      if (status === 'POSTED') {
        if (Array.isArray(payload.allocations) && payload.allocations.length > 0) {
          allocationPlan = payload.allocations
        } else if ((payload.allocationMode || 'FIFO') === 'FIFO') {
          const fifo = await computeFifoAllocations(unit.id, payload.amount, payload.payerRole || null, tx)
          allocationPlan = fifo.allocations.map((a) => ({
            unitChargeId: a.unitChargeId,
            allocatedAmount: a.allocatedAmount
          }))
        }

        if (allocationPlan.length > 0) {
          await this._applyAllocationsInTx(tx, paymentTx, allocationPlan)
        }
      }

      await writeAuditLog(tx, {
        entityType: 'Transaction',
        entityId: paymentTx.id,
        action: status === 'POSTED' ? 'POST' : 'CREATE',
        summary: `ثبت پرداخت واحد ${unit.unitNumber} به شماره ${txNumber}`,
        afterData: { amount: payload.amount, status, payerRole: paymentTx.payerRole, allocationsCount: allocationPlan.length }
      })

      return transactionRepository.findById(paymentTx.id, tx)
    })
  },

  /**
   * تخصیص دستی یا اصلاحی یک پرداخت قطعی به بدهی‌ها درون یک تراکنش اتمیک
   */
  async allocateExistingPayment(transactionId, allocations) {
    return prisma.$transaction(async (tx) => {
      const payment = await transactionRepository.findById(transactionId, tx)
      if (!payment) throw new AppError('TRANSACTION_NOT_FOUND', 'پرداخت یافت نشد.', 404)
      if (payment.status !== 'POSTED') {
        throw new AppError('INVALID_STATUS', 'فقط پرداخت‌های قطعی قابلیت تخصیص به بدهی دارند.', 422)
      }
      if (!['UNIT_PAYMENT', 'OPENING_CREDIT'].includes(payment.sourceType)) {
        throw new AppError('INVALID_SOURCE_TYPE', 'این تراکنش پرداخت واحد یا بستانکاری نیست.', 422)
      }

      await this._applyAllocationsInTx(tx, payment, allocations)

      await writeAuditLog(tx, {
        entityType: 'PaymentAllocation',
        entityId: payment.id,
        action: 'ALLOCATE',
        summary: `تخصیص مبلغ از تراکنش ${payment.transactionNumber}`,
        afterData: { allocationsCount: allocations.length }
      })

      return transactionRepository.findById(payment.id, tx)
    })
  },

  /**
   * هسته کنترل‌شده تخصیص پرداخت — تضمین عدم Over-allocation
   */
  async _applyAllocationsInTx(tx, paymentTx, allocations) {
    // قفل ردیف پرداخت در PostgreSQL برای جلوگیری از تخصیص هم‌زمان
    await tx.$queryRaw`SELECT id FROM transactions WHERE id = ${paymentTx.id}::uuid FOR UPDATE`

    const existingForPayment = await tx.paymentAllocation.aggregate({
      where: { transactionId: paymentTx.id, status: 'ACTIVE' },
      _sum: { allocatedAmount: true }
    })
    let alreadyAllocated = BigInt(existingForPayment._sum.allocatedAmount || 0n)
    const maxPayment = BigInt(paymentTx.amount)

    for (const item of allocations) {
      const allocAmount = BigInt(item.allocatedAmount)
      if (allocAmount <= 0n) {
        throw new AppError('INVALID_ALLOCATION_AMOUNT', 'مبلغ تخصیص باید بزرگ‌تر از صفر باشد.', 400)
      }

      if (alreadyAllocated + allocAmount > maxPayment) {
        throw new AppError(
          'OVER_ALLOCATION_PAYMENT',
          'مجموع مبالغ تخصیص‌داده‌شده از کل مبلغ پرداخت بیشتر می‌شود.',
          422
        )
      }

      // قفل ردیف بدهی برای جلوگیری از تداخل
      await tx.$queryRaw`SELECT id FROM unit_charges WHERE id = ${item.unitChargeId}::uuid FOR UPDATE`
      const charge = await tx.unitCharge.findFirst({
        where: { id: item.unitChargeId, deletedAt: null, status: 'ACTIVE' }
      })
      if (!charge) {
        throw new AppError('CHARGE_NOT_FOUND', 'بدهی انتخاب‌شده فعال نیست یا یافت نشد.', 404)
      }
      if (charge.unitId !== paymentTx.unitId) {
        throw new AppError('UNIT_MISMATCH', 'تخصیص پرداخت فقط به بدهی‌های همان واحد مجاز است.', 422)
      }

      const existingForCharge = await tx.paymentAllocation.aggregate({
        where: { unitChargeId: charge.id, status: 'ACTIVE' },
        _sum: { allocatedAmount: true }
      })
      const chargeRemaining = BigInt(charge.amount) - BigInt(existingForCharge._sum.allocatedAmount || 0n)
      if (allocAmount > chargeRemaining) {
        throw new AppError(
          'OVER_ALLOCATION_CHARGE',
          'مبلغ تخصیص‌داده‌شده از مانده باقی‌مانده بدهی بیشتر است.',
          422
        )
      }

      await tx.paymentAllocation.create({
        data: {
          transactionId: paymentTx.id,
          unitChargeId: charge.id,
          allocatedAmount: allocAmount,
          status: 'ACTIVE',
          note: item.note || null
        }
      })

      alreadyAllocated += allocAmount
    }
  }
}
