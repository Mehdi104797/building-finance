import { buildingRepository } from '../repositories/building.repository.js'
import { periodRepository } from '../repositories/period.repository.js'
import { AppError } from '../utils/errors.js'
import { getJalaliMonthRangeUtc, toJalaliParts } from '../../shared/utils/jalali.js'
import prisma from '../utils/prisma.js'

export async function getPrimaryBuildingOrThrow(client = prisma) {
  const building = await buildingRepository.findPrimary(client)
  if (!building) {
    throw new AppError(
      'BUILDING_NOT_FOUND',
      'اطلاعات ساختمان یافت نشد. لطفاً ابتدا Seed اولیه را اجرا کنید.',
      404
    )
  }
  return building
}

/**
 * یافتن یا ایجاد خودکار دوره مالی شمسی برای یک تاریخ میلادی مشخص.
 * اگر دوره موجود و CLOSED باشد، خطای PERIOD_CLOSED برمی‌گرداند.
 */
export async function resolveOpenPeriodForDate(buildingId, utcDate, explicitPeriodId = null, client = prisma) {
  let period = null

  if (explicitPeriodId) {
    period = await periodRepository.findById(explicitPeriodId, client)
    if (!period || period.buildingId !== buildingId) {
      throw new AppError('PERIOD_NOT_FOUND', 'دوره مالی انتخاب‌شده یافت نشد.', 404)
    }
  } else {
    const j = toJalaliParts(utcDate)
    if (!j) throw new AppError('INVALID_DATE', 'تاریخ نامعتبر است.', 400)
    period = await periodRepository.findByYearMonth(buildingId, j.jy, j.jm, client)
    if (!period) {
      const range = getJalaliMonthRangeUtc(j.jy, j.jm)
      period = await periodRepository.create(
        {
          buildingId,
          year: j.jy,
          month: j.jm,
          title: range.title,
          startDate: range.startDate,
          endDate: range.endDate,
          status: 'OPEN'
        },
        client
      )
    }
  }

  if (period.status === 'CLOSED') {
    throw new AppError(
      'PERIOD_CLOSED',
      `دوره مالی «${period.title}» بسته شده است و امکان ثبت مستقیم در آن وجود ندارد. از عملیات اصلاحی در دوره باز استفاده کنید.`,
      409
    )
  }

  return period
}
