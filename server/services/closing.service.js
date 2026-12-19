import prisma from '../utils/prisma.js'
import { periodRepository } from '../repositories/period.repository.js'
import { reportService } from './report.service.js'
import { writeAuditLog } from '../utils/audit.js'
import { AppError, serializeJsonSafe } from '../utils/errors.js'

export const closingService = {
  /**
   * بررسی ۶‌گانه پیش‌نیازهای بستن حساب ماهانه
   */
  async getClosingChecklist(periodId) {
    const period = await periodRepository.findById(periodId)
    if (!period) throw new AppError('PERIOD_NOT_FOUND', 'دوره مالی یافت نشد.', 404)

    const [
      draftCount,
      unpaidExpenseCount,
      unlinkedPaymentsNoReceipt,
      incompleteDocsCount,
      monthlyReport
    ] = await Promise.all([
      prisma.transaction.count({
        where: { fiscalPeriodId: period.id, status: 'DRAFT', deletedAt: null }
      }),
      prisma.transaction.count({
        where: { fiscalPeriodId: period.id, type: 'EXPENSE', status: 'UNPAID', deletedAt: null }
      }),
      prisma.transaction.count({
        where: {
          fiscalPeriodId: period.id,
          type: 'INCOME',
          sourceType: 'UNIT_PAYMENT',
          status: 'POSTED',
          deletedAt: null,
          receipts: { none: { deletedAt: null } },
          documents: { none: {} }
        }
      }),
      prisma.document.count({
        where: {
          deletedAt: null,
          category: 'RECEIPT',
          transactions: { none: {} },
          receiptExternalFiles: { none: { deletedAt: null } },
          receiptPdfs: { none: { deletedAt: null } },
          receiptPngs: { none: { deletedAt: null } }
        }
      }),
      reportService.getMonthlyReport(period.year, period.month)
    ])

    const checks = [
      {
        key: 'no_drafts',
        label: 'نبود تراکنش پیش‌نویس در این دوره',
        passed: draftCount === 0,
        severity: 'blocking',
        count: draftCount,
        message: draftCount === 0 ? 'هیچ پیش‌نویسی باقی نمانده است.' : `${draftCount} تراکنش پیش‌نویس وجود دارد.`
      },
      {
        key: 'unpaid_expenses',
        label: 'بررسی هزینه‌های پرداخت‌نشده دوره',
        passed: unpaidExpenseCount === 0,
        severity: 'warning',
        count: unpaidExpenseCount,
        message: unpaidExpenseCount === 0 ? 'تمام هزینه‌های دوره تسویه شده‌اند.' : `${unpaidExpenseCount} هزینه پرداخت‌نشده وجود دارد (به دوره بعد منتقل می‌شود).`
      },
      {
        key: 'payments_receipts',
        label: 'بررسی رسید پرداختی‌های واحدها',
        passed: unlinkedPaymentsNoReceipt === 0,
        severity: 'warning',
        count: unlinkedPaymentsNoReceipt,
        message: unlinkedPaymentsNoReceipt === 0 ? 'تمام پرداخت‌ها دارای رسید/سند هستند.' : `${unlinkedPaymentsNoReceipt} پرداخت فاقد رسید است.`
      },
      {
        key: 'account_balances_valid',
        label: 'قابل محاسبه بودن موجودی حساب‌ها',
        passed: Array.isArray(monthlyReport.accounts),
        severity: 'blocking',
        count: monthlyReport.accounts.length,
        message: `موجودی ${monthlyReport.accounts.length} حساب با موفقیت محاسبه شد.`
      },
      {
        key: 'orphan_documents',
        label: 'بررسی اسناد ناقص یا متصل‌نشده',
        passed: incompleteDocsCount === 0,
        severity: 'warning',
        count: incompleteDocsCount,
        message: incompleteDocsCount === 0 ? 'سند معلق بدون ارتباط وجود ندارد.' : `${incompleteDocsCount} سند بدون تراکنش مرتبط موجود است.`
      }
    ]

    const hasBlockingFailure = checks.some((c) => c.severity === 'blocking' && !c.passed)

    return {
      period,
      checks,
      canClose: period.status === 'OPEN' && !hasBlockingFailure,
      report: monthlyReport
    }
  },

  /**
   * نهایی‌سازی و بستن دوره مالی با ثبت اسنپ‌شات ماندگار گزارش نهایی
   */
  async closePeriod(periodId, { closingNotes = '', acknowledgeWarnings = false } = {}) {
    const checklist = await this.getClosingChecklist(periodId)
    if (checklist.period.status === 'CLOSED') {
      throw new AppError('ALREADY_CLOSED', 'این دوره مالی قبلاً بسته شده است.', 409)
    }
    if (!checklist.canClose) {
      throw new AppError(
        'CLOSING_BLOCKED',
        'پیش‌نیازهای الزامی بستن ماه برآورده نشده‌اند. ابتدا پیش‌نویس‌ها را تعیین تکلیف کنید.',
        422,
        { checks: checklist.checks }
      )
    }
    const hasWarnings = checklist.checks.some((c) => c.severity === 'warning' && !c.passed)
    if (hasWarnings && !acknowledgeWarnings) {
      throw new AppError(
        'WARNINGS_NOT_ACKNOWLEDGED',
        'موارد هشداری (هزینه پرداخت‌نشده یا پرداخت بدون رسید) وجود دارد. برای بستن ماه، تأیید صریح هشدارها الزامی است.',
        409,
        { checks: checklist.checks }
      )
    }

    const snapshot = serializeJsonSafe({
      closedAt: new Date().toISOString(),
      checks: checklist.checks,
      report: checklist.report,
      closingNotes
    })

    return prisma.$transaction(async (tx) => {
      const updated = await tx.fiscalPeriod.update({
        where: { id: periodId },
        data: {
          status: 'CLOSED',
          closedAt: new Date(),
          closingNotes: closingNotes || null,
          closingSnapshot: snapshot
        }
      })

      await writeAuditLog(tx, {
        entityType: 'FiscalPeriod',
        entityId: periodId,
        action: 'CLOSE_PERIOD',
        summary: `بستن حساب دوره مالی «${updated.title}»`,
        afterData: {
          closingBalance: checklist.report.closingBalance,
          totalIncome: checklist.report.totalIncome,
          totalExpense: checklist.report.totalExpense
        }
      })

      return updated
    })
  }
}
