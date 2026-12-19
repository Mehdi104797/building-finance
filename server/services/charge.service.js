import prisma from '../utils/prisma.js'
import { chargeRepository } from '../repositories/charge.repository.js'
import { unitRepository } from '../repositories/unit.repository.js'
import { periodRepository } from '../repositories/period.repository.js'
import { getPrimaryBuildingOrThrow, resolveOpenPeriodForDate } from './context.service.js'
import { nextDocumentNumber } from '../utils/sequence.js'
import { writeAuditLog } from '../utils/audit.js'
import { AppError } from '../utils/errors.js'
import { toJalaliParts } from '#shared/utils/jalali.js'

export const chargeService = {
  async list(filters = {}) {
    const result = await chargeRepository.findMany(filters)
    const enriched = result.items.map((c) => {
      const allocated = c.allocations.reduce((sum, a) => sum + BigInt(a.allocatedAmount), 0n)
      const remaining = BigInt(c.amount) - allocated
      return {
        ...c,
        allocatedAmount: allocated,
        remainingAmount: remaining,
        paymentStatus: remaining <= 0n ? 'PAID' : (allocated > 0n ? 'PARTIAL' : 'UNPAID')
      }
    })
    return { items: enriched, total: result.total }
  },

  async getOpenChargesForUnit(unitId, responsiblePartyType = null) {
    return chargeRepository.findOpenChargesForUnit(unitId, responsiblePartyType)
  },

  async createSingle(payload) {
    return prisma.$transaction(async (tx) => {
      const building = await getPrimaryBuildingOrThrow(tx)
      const unit = await unitRepository.findById(payload.unitId, tx)
      if (!unit || unit.buildingId !== building.id) {
        throw new AppError('UNIT_NOT_FOUND', 'ÙˆØ§Ø­Ø¯ Ù…ÙˆØ±Ø¯ Ù†Ø¸Ø± ÛŒØ§ÙØª Ù†Ø´Ø¯.', 404)
      }

      const period = await resolveOpenPeriodForDate(building.id, payload.dueDate, payload.fiscalPeriodId, tx)

      // Ú©Ù†ØªØ±Ù„ Ø¹Ø¯Ù… ØªÚ©Ø±Ø§Ø± Ø´Ø§Ø±Ú˜ Ù…Ø§Ù‡Ø§Ù†Ù‡ Ø¨Ø±Ø§ÛŒ ÙˆØ§Ø­Ø¯/Ø¯ÙˆØ±Ù‡/Ù†Ù‚Ø´
      if (payload.chargeType === 'MONTHLY_CHARGE') {
        const dup = await tx.unitCharge.findFirst({
          where: {
            unitId: unit.id,
            fiscalPeriodId: period.id,
            chargeType: 'MONTHLY_CHARGE',
            responsiblePartyType: payload.responsiblePartyType,
            status: 'ACTIVE',
            deletedAt: null
          }
        })
        if (dup) {
          throw new AppError(
            'DUPLICATE_MONTHLY_CHARGE',
            `Ø´Ø§Ø±Ú˜ Ù…Ø§Ù‡Ø§Ù†Ù‡ Ø¨Ø±Ø§ÛŒ ÙˆØ§Ø­Ø¯ ${unit.unitNumber} Ø¯Ø± Ø¯ÙˆØ±Ù‡ Â«${period.title}Â» Ù‚Ø¨Ù„Ø§Ù‹ Ø«Ø¨Øª Ø´Ø¯Ù‡ Ø§Ø³Øª.`,
            409
          )
        }
      }

      const charge = await chargeRepository.create(
        {
          unitId: unit.id,
          fiscalPeriodId: period.id,
          chargeType: payload.chargeType,
          responsiblePartyType: payload.responsiblePartyType,
          amount: payload.amount,
          dueDate: payload.dueDate,
          status: 'ACTIVE',
          description: payload.description || null
        },
        tx
      )

      await writeAuditLog(tx, {
        entityType: 'UnitCharge',
        entityId: charge.id,
        action: 'CREATE',
        summary: `Ø«Ø¨Øª Ø´Ø§Ø±Ú˜/Ø¨Ø¯Ù‡ÛŒ Ø¨Ø±Ø§ÛŒ ÙˆØ§Ø­Ø¯ ${unit.unitNumber} (${period.title})`,
        afterData: { unitId: unit.id, periodId: period.id, amount: charge.amount, chargeType: charge.chargeType }
      })

      return charge
    })
  },

  /**
   * Ø«Ø¨Øª Ø´Ø§Ø±Ú˜ Ú¯Ø±ÙˆÙ‡ÛŒ Ø¨Ø±Ø§ÛŒ ÙˆØ§Ø­Ø¯Ù‡Ø§ Ø¨Ø§ Ø§Ù…Ú©Ø§Ù† Ù…Ø¨Ù„Øº Ù…ØªÙØ§ÙˆØª Ø¨Ø±Ø§ÛŒ Ù‡Ø± ÙˆØ§Ø­Ø¯
   */
  async createBulk({ fiscalPeriodId, dueDate, responsiblePartyType = 'RESIDENT', chargeType = 'MONTHLY_CHARGE', description = null, items }) {
    return prisma.$transaction(async (tx) => {
      const building = await getPrimaryBuildingOrThrow(tx)
      const period = await resolveOpenPeriodForDate(building.id, dueDate, fiscalPeriodId, tx)

      const created = []
      const skipped = []

      for (const item of items) {
        const unit = await unitRepository.findById(item.unitId, tx)
        if (!unit || unit.buildingId !== building.id) {
          throw new AppError('UNIT_NOT_FOUND', `ÙˆØ§Ø­Ø¯ Ø¨Ø§ Ø´Ù†Ø§Ø³Ù‡ ${item.unitId} ÛŒØ§ÙØª Ù†Ø´Ø¯.`, 404)
        }

        const role = item.responsiblePartyType || responsiblePartyType

        if (chargeType === 'MONTHLY_CHARGE') {
          const dup = await tx.unitCharge.findFirst({
            where: {
              unitId: unit.id,
              fiscalPeriodId: period.id,
              chargeType: 'MONTHLY_CHARGE',
              responsiblePartyType: role,
              status: 'ACTIVE',
              deletedAt: null
            }
          })
          if (dup) {
            skipped.push({ unitId: unit.id, unitNumber: unit.unitNumber, reason: 'Ù‚Ø¨Ù„Ø§Ù‹ Ø«Ø¨Øª Ø´Ø¯Ù‡ Ø§Ø³Øª' })
            continue
          }
        }

        const charge = await chargeRepository.create(
          {
            unitId: unit.id,
            fiscalPeriodId: period.id,
            chargeType,
            responsiblePartyType: role,
            amount: item.amount,
            dueDate,
            status: 'ACTIVE',
            description: item.description ?? description
          },
          tx
        )
        created.push(charge)
      }

      await writeAuditLog(tx, {
        entityType: 'UnitCharge',
        entityId: period.id,
        action: 'BULK_CREATE',
        summary: `Ø«Ø¨Øª Ú¯Ø±ÙˆÙ‡ÛŒ ${created.length} Ø´Ø§Ø±Ú˜ Ø¯Ø± Ø¯ÙˆØ±Ù‡ Â«${period.title}Â» (${skipped.length} Ù…ÙˆØ±Ø¯ ØªÚ©Ø±Ø§Ø±ÛŒ Ø±Ø¯ Ø´Ø¯)`,
        afterData: { createdCount: created.length, skippedCount: skipped.length }
      })

      return { period, created, skipped }
    })
  },

  /**
   * Ø«Ø¨Øª Ø¨Ø³ØªØ§Ù†Ú©Ø§Ø±ÛŒ Ø§ÙˆÙ„ÛŒÙ‡ ØºÛŒØ±Ù†Ù‚Ø¯ÛŒ Ø¨Ø±Ø§ÛŒ ÙˆØ§Ø­Ø¯ (Ø¨Ø¯ÙˆÙ† ØªØºÛŒÛŒØ± Ù…ÙˆØ¬ÙˆØ¯ÛŒ Ø­Ø³Ø§Ø¨ Ø¨Ø§Ù†Ú©ÛŒ/ØµÙ†Ø¯ÙˆÙ‚!)
   */
  async createOpeningCredit({ unitId, payerRole = 'RESIDENT', amount, occurredAt, description }) {
    return prisma.$transaction(async (tx) => {
      const building = await getPrimaryBuildingOrThrow(tx)
      const unit = await unitRepository.findById(unitId, tx)
      if (!unit || unit.buildingId !== building.id) {
        throw new AppError('UNIT_NOT_FOUND', 'ÙˆØ§Ø­Ø¯ Ù…ÙˆØ±Ø¯ Ù†Ø¸Ø± ÛŒØ§ÙØª Ù†Ø´Ø¯.', 404)
      }
      const period = await resolveOpenPeriodForDate(building.id, occurredAt, null, tx)
      const j = toJalaliParts(occurredAt)
      const txNumber = await nextDocumentNumber(tx, 'ADJ', j.jy)

      const creditTx = await tx.transaction.create({
        data: {
          buildingId: building.id,
          transactionNumber: txNumber,
          type: 'ADJUSTMENT',
          sourceType: 'OPENING_CREDIT',
          direction: 'IN',
          status: 'POSTED',
          amount,
          affectsAccountBalance: false, // Ø¨Ø³ÛŒØ§Ø± Ù…Ù‡Ù…: Ø¨Ø³ØªØ§Ù†Ú©Ø§Ø±ÛŒ Ø§ÙˆÙ„ÛŒÙ‡ Ù†Ù‚Ø¯ÛŒ Ù†ÛŒØ³Øª Ùˆ Ù…ÙˆØ¬ÙˆØ¯ÛŒ Ø¨Ø§Ù†Ú© Ø±Ø§ Ø§ÙØ²Ø§ÛŒØ´ Ù†Ù…ÛŒâ€ŒØ¯Ù‡Ø¯
          occurredAt,
          paidAt: occurredAt,
          postedAt: new Date(),
          fiscalPeriodId: period.id,
          accountId: null,
          unitId: unit.id,
          payerRole,
          title: `Ø¨Ø³ØªØ§Ù†Ú©Ø§Ø±ÛŒ Ø§ÙˆÙ„ÛŒÙ‡ ÙˆØ§Ø­Ø¯ ${unit.unitNumber}`,
          description: description || 'Ø«Ø¨Øª Ø¨Ø³ØªØ§Ù†Ú©Ø§Ø±ÛŒ Ù‚Ø¨Ù„ÛŒ ÙˆØ§Ø­Ø¯'
        }
      })

      await writeAuditLog(tx, {
        entityType: 'Transaction',
        entityId: creditTx.id,
        action: 'CREATE_OPENING_CREDIT',
        summary: `Ø«Ø¨Øª Ø¨Ø³ØªØ§Ù†Ú©Ø§Ø±ÛŒ Ø§ÙˆÙ„ÛŒÙ‡ ØºÛŒØ±Ù†Ù‚Ø¯ÛŒ Ø¨Ø±Ø§ÛŒ ÙˆØ§Ø­Ø¯ ${unit.unitNumber}`,
        afterData: { transactionNumber: txNumber, amount, payerRole }
      })

      return creditTx
    })
  },

  /**
   * Ù…Ø­Ø§Ø³Ø¨Ù‡ Ù…Ø§Ù†Ø¯Ù‡ Ø­Ø³Ø§Ø¨ Ø¯Ù‚ÛŒÙ‚ Ù‡Ø± ÙˆØ§Ø­Ø¯ (Ú©Ù„ÛŒ Ùˆ Ø¨Ù‡ ØªÙÚ©ÛŒÚ© Ù…Ø§Ù„Ú©/Ø³Ø§Ú©Ù†) Ø§Ø² Ø±ÙˆÛŒ Ø§Ø·Ù„Ø§Ø¹Ø§Øª ÙˆØ§Ù‚Ø¹ÛŒ Ø¯ÛŒØªØ§Ø¨ÛŒØ³
   */
  async getUnitBalanceSummary(unitId, client = prisma) {
    const [charges, credits, allocations] = await Promise.all([
      client.unitCharge.findMany({
        where: { unitId, status: 'ACTIVE', deletedAt: null },
        select: { id: true, amount: true, responsiblePartyType: true }
      }),
      client.transaction.findMany({
        where: {
          unitId,
          status: 'POSTED',
          sourceType: { in: ['UNIT_PAYMENT', 'OPENING_CREDIT'] },
          deletedAt: null
        },
        select: { id: true, amount: true, payerRole: true, sourceType: true }
      }),
      client.paymentAllocation.findMany({
        where: {
          status: 'ACTIVE',
          transaction: { unitId, status: 'POSTED', deletedAt: null }
        },
        select: { allocatedAmount: true, unitCharge: { select: { responsiblePartyType: true } } }
      })
    ])

    const sumRole = (role) => {
      const totalCharges = charges
        .filter((c) => !role || c.responsiblePartyType === role)
        .reduce((s, c) => s + BigInt(c.amount), 0n)
      const totalPaid = credits
        .filter((t) => !role || (t.payerRole || 'RESIDENT') === role)
        .reduce((s, t) => s + BigInt(t.amount), 0n)
      const totalAllocated = allocations
        .filter((a) => !role || a.unitCharge.responsiblePartyType === role)
        .reduce((s, a) => s + BigInt(a.allocatedAmount), 0n)
      const net = totalCharges - totalPaid // Ù…Ø«Ø¨Øª = Ø¨Ø¯Ù‡Ú©Ø§Ø±ØŒ Ù…Ù†ÙÛŒ = Ø¨Ø³ØªØ§Ù†Ú©Ø§Ø±
      return {
        totalCharges,
        totalPaid,
        totalAllocated,
        unallocatedCredit: totalPaid - totalAllocated,
        netBalance: net,
        debtAmount: net > 0n ? net : 0n,
        creditAmount: net < 0n ? -net : 0n
      }
    }

    return {
      total: sumRole(null),
      owner: sumRole('OWNER'),
      resident: sumRole('RESIDENT')
    }
  },

  async cancelCharge(id) {
    return prisma.$transaction(async (tx) => {
      const charge = await chargeRepository.findById(id, tx)
      if (!charge) throw new AppError('CHARGE_NOT_FOUND', 'Ø´Ø§Ø±Ú˜ Ù…ÙˆØ±Ø¯ Ù†Ø¸Ø± ÛŒØ§ÙØª Ù†Ø´Ø¯.', 404)
      if (charge.fiscalPeriod.status === 'CLOSED') {
        throw new AppError('PERIOD_CLOSED', 'Ø§Ù…Ú©Ø§Ù† Ù„ØºÙˆ Ø´Ø§Ø±Ú˜ Ø¯Ø± Ø¯ÙˆØ±Ù‡ Ù…Ø§Ù„ÛŒ Ø¨Ø³ØªÙ‡â€ŒØ´Ø¯Ù‡ ÙˆØ¬ÙˆØ¯ Ù†Ø¯Ø§Ø±Ø¯.', 409)
      }
      if (charge.allocations.length > 0) {
        throw new AppError(
          'CHARGE_HAS_ALLOCATIONS',
          'Ø¨Ù‡ Ø§ÛŒÙ† Ø¨Ø¯Ù‡ÛŒ Ù¾Ø±Ø¯Ø§Ø®Øª ØªØ®ØµÛŒØµ Ø¯Ø§Ø¯Ù‡ Ø´Ø¯Ù‡ Ø§Ø³ØªØ› Ø§Ø¨ØªØ¯Ø§ ØªØ®ØµÛŒØµ ÛŒØ§ Ù¾Ø±Ø¯Ø§Ø®Øª Ù…Ø±ØªØ¨Ø· Ø±Ø§ Ø§Ø¨Ø·Ø§Ù„ Ú©Ù†ÛŒØ¯.',
          409
        )
      }
      const updated = await chargeRepository.update(id, { status: 'CANCELLED' }, tx)
      await writeAuditLog(tx, {
        entityType: 'UnitCharge',
        entityId: id,
        action: 'CANCEL',
        summary: `Ù„ØºÙˆ Ø´Ø§Ø±Ú˜ ÙˆØ§Ø­Ø¯ ${charge.unit.unitNumber}`
      })
      return updated
    })
  }
}
