import prisma from '../utils/prisma.js'
import { chargeRepository } from '../repositories/charge.repository.js'
import { unitRepository } from '../repositories/unit.repository.js'
import { periodRepository } from '../repositories/period.repository.js'
import { getPrimaryBuildingOrThrow, resolveOpenPeriodForDate } from './context.service.js'
import { nextDocumentNumber } from '../utils/sequence.js'
import { writeAuditLog } from '../utils/audit.js'
import { AppError } from '../utils/errors.js'
import { toJalaliParts } from '../../shared/utils/jalali.js'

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
        throw new AppError('UNIT_NOT_FOUND', 'واحد مورد نظر یافت نشد.', 404)
      }

      const period = await resolveOpenPeriodForDate(building.id, payload.dueDate, payload.fiscalPeriodId, tx)

      // کنترل عدم تکرار شارژ ماهانه برای واحد/دوره/نقش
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
            `شارژ ماهانه برای واحد ${unit.unitNumber} در دوره «${period.title}» قبلاً ثبت شده است.`,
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
        summary: `ثبت شارژ/بدهی برای واحد ${unit.unitNumber} (${period.title})`,
        afterData: { unitId: unit.id, periodId: period.id, amount: charge.amount, chargeType: charge.chargeType }
      })

      return charge
    })
  },

  /**
   * ثبت شارژ گروهی برای واحدها با امکان مبلغ متفاوت برای هر واحد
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
          throw new AppError('UNIT_NOT_FOUND', `واحد با شناسه ${item.unitId} یافت نشد.`, 404)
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
            skipped.push({ unitId: unit.id, unitNumber: unit.unitNumber, reason: 'قبلاً ثبت شده است' })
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
        summary: `ثبت گروهی ${created.length} شارژ در دوره «${period.title}» (${skipped.length} مورد تکراری رد شد)`,
        afterData: { createdCount: created.length, skippedCount: skipped.length }
      })

      return { period, created, skipped }
    })
  },

  /**
   * ثبت بستانکاری اولیه غیرنقدی برای واحد (بدون تغییر موجودی حساب بانکی/صندوق!)
   */
  async createOpeningCredit({ unitId, payerRole = 'RESIDENT', amount, occurredAt, description }) {
    return prisma.$transaction(async (tx) => {
      const building = await getPrimaryBuildingOrThrow(tx)
      const unit = await unitRepository.findById(unitId, tx)
      if (!unit || unit.buildingId !== building.id) {
        throw new AppError('UNIT_NOT_FOUND', 'واحد مورد نظر یافت نشد.', 404)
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
          affectsAccountBalance: false, // بسیار مهم: بستانکاری اولیه نقدی نیست و موجودی بانک را افزایش نمی‌دهد
          occurredAt,
          paidAt: occurredAt,
          postedAt: new Date(),
          fiscalPeriodId: period.id,
          accountId: null,
          unitId: unit.id,
          payerRole,
          title: `بستانکاری اولیه واحد ${unit.unitNumber}`,
          description: description || 'ثبت بستانکاری قبلی واحد'
        }
      })

      await writeAuditLog(tx, {
        entityType: 'Transaction',
        entityId: creditTx.id,
        action: 'CREATE_OPENING_CREDIT',
        summary: `ثبت بستانکاری اولیه غیرنقدی برای واحد ${unit.unitNumber}`,
        afterData: { transactionNumber: txNumber, amount, payerRole }
      })

      return creditTx
    })
  },

  /**
   * محاسبه مانده حساب دقیق هر واحد (کلی و به تفکیک مالک/ساکن) از روی اطلاعات واقعی دیتابیس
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
      const net = totalCharges - totalPaid // مثبت = بدهکار، منفی = بستانکار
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
      if (!charge) throw new AppError('CHARGE_NOT_FOUND', 'شارژ مورد نظر یافت نشد.', 404)
      if (charge.fiscalPeriod.status === 'CLOSED') {
        throw new AppError('PERIOD_CLOSED', 'امکان لغو شارژ در دوره مالی بسته‌شده وجود ندارد.', 409)
      }
      if (charge.allocations.length > 0) {
        throw new AppError(
          'CHARGE_HAS_ALLOCATIONS',
          'به این بدهی پرداخت تخصیص داده شده است؛ ابتدا تخصیص یا پرداخت مرتبط را ابطال کنید.',
          409
        )
      }
      const updated = await chargeRepository.update(id, { status: 'CANCELLED' }, tx)
      await writeAuditLog(tx, {
        entityType: 'UnitCharge',
        entityId: id,
        action: 'CANCEL',
        summary: `لغو شارژ واحد ${charge.unit.unitNumber}`
      })
      return updated
    })
  }
}
