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
import { toJalaliParts } from '#shared/utils/jalali.js'

/**
 * Ù¾ÛŒØ´â€ŒÙ…Ø­Ø§Ø³Ø¨Ù‡ ØªØ®ØµÛŒØµ FIFO (Ø¨Ø¯ÙˆÙ† ØªØºÛŒÛŒØ± Ø¯ÛŒØªØ§Ø¨ÛŒØ³) Ø¨Ø±Ø§ÛŒ Ù†Ù…Ø§ÛŒØ´ Ù¾ÛŒØ´â€ŒÙ†Ù…Ø§ÛŒØ´ Ùˆ Ø§Ù…Ú©Ø§Ù† ÙˆÛŒØ±Ø§ÛŒØ´ Ù‚Ø¨Ù„ Ø§Ø² Ø«Ø¨Øª Ù†Ù‡Ø§ÛŒÛŒ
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
   * Ø«Ø¨Øª Ù¾Ø±Ø¯Ø§Ø®Øª ÙˆØ§Ø­Ø¯ Ø¯Ø±ÙˆÙ† ÛŒÚ© Prisma Transaction Ø§ØªÙ…ÛŒÚ©
   * - ØªØ±Ø§Ú©Ù†Ø´ INCOME Ø¨Ø§ sourceType = 'UNIT_PAYMENT' Ø§ÛŒØ¬Ø§Ø¯ Ù…ÛŒâ€ŒØ´ÙˆØ¯ (Ù‡ÛŒÚ† Ø«Ø¨Øª Ø¯ÙˆØ¨Ù„ Ø¯Ø± Ø¯Ø±Ø¢Ù…Ø¯Ù‡Ø§ Ø±Ø® Ù†Ù…ÛŒâ€ŒØ¯Ù‡Ø¯).
   * - Ø§Ú¯Ø± allocationMode = 'FIFO' Ùˆ allocations Ø®Ø§Ù„ÛŒ Ø¨Ø§Ø´Ø¯ØŒ Ø¨Ù‡ ØµÙˆØ±Øª Ø®ÙˆØ¯Ú©Ø§Ø± Ø¨Ù‡ Ù‚Ø¯ÛŒÙ…ÛŒâ€ŒØªØ±ÛŒÙ† Ø¨Ø¯Ù‡ÛŒâ€ŒÙ‡Ø§ ØªØ®ØµÛŒØµ Ù…ÛŒâ€ŒÛŒØ§Ø¨Ø¯.
   * - Ø§Ú¯Ø± Ù…Ø¨Ù„Øº Ù¾Ø±Ø¯Ø§Ø®Øª Ø¨ÛŒØ´ØªØ± Ø§Ø² Ø¨Ø¯Ù‡ÛŒ Ø¨Ø§Ø´Ø¯ØŒ Ù…Ø§Ø²Ø§Ø¯ Ø¨Ù‡ Ø¹Ù†ÙˆØ§Ù† Ø¨Ø³ØªØ§Ù†Ú©Ø§Ø±ÛŒ ØªØ®ØµÛŒØµâ€ŒÙ†ÛŒØ§ÙØªÙ‡ ÙˆØ§Ø­Ø¯ Ø­ÙØ¸ Ù…ÛŒâ€ŒØ´ÙˆØ¯.
   */
  async createPayment(payload) {
    return prisma.$transaction(async (tx) => {
      const building = await getPrimaryBuildingOrThrow(tx)
      const unit = await unitRepository.findById(payload.unitId, tx)
      if (!unit || unit.buildingId !== building.id) {
        throw new AppError('UNIT_NOT_FOUND', 'ÙˆØ§Ø­Ø¯ Ù…ÙˆØ±Ø¯ Ù†Ø¸Ø± ÛŒØ§ÙØª Ù†Ø´Ø¯.', 404)
      }

      const status = payload.status === 'DRAFT' ? 'DRAFT' : 'POSTED'
      const paidDate = payload.paidAt || payload.occurredAt
      const period = await resolveOpenPeriodForDate(building.id, paidDate, payload.fiscalPeriodId, tx)

      if (status === 'POSTED') {
        if (!payload.accountId) {
          throw new AppError('ACCOUNT_REQUIRED', 'Ø¨Ø±Ø§ÛŒ Ø«Ø¨Øª Ù‚Ø·Ø¹ÛŒ Ù¾Ø±Ø¯Ø§Ø®ØªØŒ Ø§Ù†ØªØ®Ø§Ø¨ Ø­Ø³Ø§Ø¨ Ù…Ù‚ØµØ¯ Ø§Ù„Ø²Ø§Ù…ÛŒ Ø§Ø³Øª.', 400)
        }
        const account = await accountRepository.findById(payload.accountId, tx)
        if (!account || account.buildingId !== building.id) {
          throw new AppError('ACCOUNT_NOT_FOUND', 'Ø­Ø³Ø§Ø¨ Ù…Ù‚ØµØ¯ ÛŒØ§ÙØª Ù†Ø´Ø¯.', 404)
        }
      }

      // Ø¯Ø³ØªÙ‡â€ŒØ¨Ù†Ø¯ÛŒ Ø³ÛŒØ³ØªÙ…ÛŒ Â«Ø´Ø§Ø±Ú˜ Ø¯Ø±ÛŒØ§ÙØªÛŒ ÙˆØ§Ø­Ø¯Ù‡Ø§Â»
      let chargeCategory = await categoryRepository.findByCode(building.id, 'INC_UNIT_CHARGE', tx)
      if (!chargeCategory) {
        chargeCategory = await categoryRepository.create(
          {
            buildingId: building.id,
            name: 'Ø´Ø§Ø±Ú˜ Ø¯Ø±ÛŒØ§ÙØªÛŒ ÙˆØ§Ø­Ø¯Ù‡Ø§',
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
          title: payload.title || `Ù¾Ø±Ø¯Ø§Ø®Øª Ø´Ø§Ø±Ú˜ ÙˆØ§Ø­Ø¯ ${unit.unitNumber} (${period.title})`,
          description: payload.description || null
        }
      })

      // ØªØ®ØµÛŒØµ Ù¾Ø±Ø¯Ø§Ø®Øª ÙÙ‚Ø· Ø¨Ø±Ø§ÛŒ ØªØ±Ø§Ú©Ù†Ø´â€ŒÙ‡Ø§ÛŒ Ù‚Ø·Ø¹ÛŒ POSTED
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
        summary: `Ø«Ø¨Øª Ù¾Ø±Ø¯Ø§Ø®Øª ÙˆØ§Ø­Ø¯ ${unit.unitNumber} Ø¨Ù‡ Ø´Ù…Ø§Ø±Ù‡ ${txNumber}`,
        afterData: { amount: payload.amount, status, payerRole: paymentTx.payerRole, allocationsCount: allocationPlan.length }
      })

      return transactionRepository.findById(paymentTx.id, tx)
    })
  },

  /**
   * ØªØ®ØµÛŒØµ Ø¯Ø³ØªÛŒ ÛŒØ§ Ø§ØµÙ„Ø§Ø­ÛŒ ÛŒÚ© Ù¾Ø±Ø¯Ø§Ø®Øª Ù‚Ø·Ø¹ÛŒ Ø¨Ù‡ Ø¨Ø¯Ù‡ÛŒâ€ŒÙ‡Ø§ Ø¯Ø±ÙˆÙ† ÛŒÚ© ØªØ±Ø§Ú©Ù†Ø´ Ø§ØªÙ…ÛŒÚ©
   */
  async allocateExistingPayment(transactionId, allocations) {
    return prisma.$transaction(async (tx) => {
      const payment = await transactionRepository.findById(transactionId, tx)
      if (!payment) throw new AppError('TRANSACTION_NOT_FOUND', 'Ù¾Ø±Ø¯Ø§Ø®Øª ÛŒØ§ÙØª Ù†Ø´Ø¯.', 404)
      if (payment.status !== 'POSTED') {
        throw new AppError('INVALID_STATUS', 'ÙÙ‚Ø· Ù¾Ø±Ø¯Ø§Ø®Øªâ€ŒÙ‡Ø§ÛŒ Ù‚Ø·Ø¹ÛŒ Ù‚Ø§Ø¨Ù„ÛŒØª ØªØ®ØµÛŒØµ Ø¨Ù‡ Ø¨Ø¯Ù‡ÛŒ Ø¯Ø§Ø±Ù†Ø¯.', 422)
      }
      if (!['UNIT_PAYMENT', 'OPENING_CREDIT'].includes(payment.sourceType)) {
        throw new AppError('INVALID_SOURCE_TYPE', 'Ø§ÛŒÙ† ØªØ±Ø§Ú©Ù†Ø´ Ù¾Ø±Ø¯Ø§Ø®Øª ÙˆØ§Ø­Ø¯ ÛŒØ§ Ø¨Ø³ØªØ§Ù†Ú©Ø§Ø±ÛŒ Ù†ÛŒØ³Øª.', 422)
      }

      await this._applyAllocationsInTx(tx, payment, allocations)

      await writeAuditLog(tx, {
        entityType: 'PaymentAllocation',
        entityId: payment.id,
        action: 'ALLOCATE',
        summary: `ØªØ®ØµÛŒØµ Ù…Ø¨Ù„Øº Ø§Ø² ØªØ±Ø§Ú©Ù†Ø´ ${payment.transactionNumber}`,
        afterData: { allocationsCount: allocations.length }
      })

      return transactionRepository.findById(payment.id, tx)
    })
  },

  /**
   * Ù‡Ø³ØªÙ‡ Ú©Ù†ØªØ±Ù„â€ŒØ´Ø¯Ù‡ ØªØ®ØµÛŒØµ Ù¾Ø±Ø¯Ø§Ø®Øª â€” ØªØ¶Ù…ÛŒÙ† Ø¹Ø¯Ù… Over-allocation
   */
  async _applyAllocationsInTx(tx, paymentTx, allocations) {
    // Ù‚ÙÙ„ Ø±Ø¯ÛŒÙ Ù¾Ø±Ø¯Ø§Ø®Øª Ø¯Ø± PostgreSQL Ø¨Ø±Ø§ÛŒ Ø¬Ù„ÙˆÚ¯ÛŒØ±ÛŒ Ø§Ø² ØªØ®ØµÛŒØµ Ù‡Ù…â€ŒØ²Ù…Ø§Ù†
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
        throw new AppError('INVALID_ALLOCATION_AMOUNT', 'Ù…Ø¨Ù„Øº ØªØ®ØµÛŒØµ Ø¨Ø§ÛŒØ¯ Ø¨Ø²Ø±Ú¯â€ŒØªØ± Ø§Ø² ØµÙØ± Ø¨Ø§Ø´Ø¯.', 400)
      }

      if (alreadyAllocated + allocAmount > maxPayment) {
        throw new AppError(
          'OVER_ALLOCATION_PAYMENT',
          'Ù…Ø¬Ù…ÙˆØ¹ Ù…Ø¨Ø§Ù„Øº ØªØ®ØµÛŒØµâ€ŒØ¯Ø§Ø¯Ù‡â€ŒØ´Ø¯Ù‡ Ø§Ø² Ú©Ù„ Ù…Ø¨Ù„Øº Ù¾Ø±Ø¯Ø§Ø®Øª Ø¨ÛŒØ´ØªØ± Ù…ÛŒâ€ŒØ´ÙˆØ¯.',
          422
        )
      }

      // Ù‚ÙÙ„ Ø±Ø¯ÛŒÙ Ø¨Ø¯Ù‡ÛŒ Ø¨Ø±Ø§ÛŒ Ø¬Ù„ÙˆÚ¯ÛŒØ±ÛŒ Ø§Ø² ØªØ¯Ø§Ø®Ù„
      await tx.$queryRaw`SELECT id FROM unit_charges WHERE id = ${item.unitChargeId}::uuid FOR UPDATE`
      const charge = await tx.unitCharge.findFirst({
        where: { id: item.unitChargeId, deletedAt: null, status: 'ACTIVE' }
      })
      if (!charge) {
        throw new AppError('CHARGE_NOT_FOUND', 'Ø¨Ø¯Ù‡ÛŒ Ø§Ù†ØªØ®Ø§Ø¨â€ŒØ´Ø¯Ù‡ ÙØ¹Ø§Ù„ Ù†ÛŒØ³Øª ÛŒØ§ ÛŒØ§ÙØª Ù†Ø´Ø¯.', 404)
      }
      if (charge.unitId !== paymentTx.unitId) {
        throw new AppError('UNIT_MISMATCH', 'ØªØ®ØµÛŒØµ Ù¾Ø±Ø¯Ø§Ø®Øª ÙÙ‚Ø· Ø¨Ù‡ Ø¨Ø¯Ù‡ÛŒâ€ŒÙ‡Ø§ÛŒ Ù‡Ù…Ø§Ù† ÙˆØ§Ø­Ø¯ Ù…Ø¬Ø§Ø² Ø§Ø³Øª.', 422)
      }

      const existingForCharge = await tx.paymentAllocation.aggregate({
        where: { unitChargeId: charge.id, status: 'ACTIVE' },
        _sum: { allocatedAmount: true }
      })
      const chargeRemaining = BigInt(charge.amount) - BigInt(existingForCharge._sum.allocatedAmount || 0n)
      if (allocAmount > chargeRemaining) {
        throw new AppError(
          'OVER_ALLOCATION_CHARGE',
          'Ù…Ø¨Ù„Øº ØªØ®ØµÛŒØµâ€ŒØ¯Ø§Ø¯Ù‡â€ŒØ´Ø¯Ù‡ Ø§Ø² Ù…Ø§Ù†Ø¯Ù‡ Ø¨Ø§Ù‚ÛŒâ€ŒÙ…Ø§Ù†Ø¯Ù‡ Ø¨Ø¯Ù‡ÛŒ Ø¨ÛŒØ´ØªØ± Ø§Ø³Øª.',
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
