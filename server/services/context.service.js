import { buildingRepository } from '../repositories/building.repository.js'
import { periodRepository } from '../repositories/period.repository.js'
import { AppError } from '../utils/errors.js'
import { getJalaliMonthRangeUtc, toJalaliParts } from '#shared/utils/jalali.js'
import prisma from '../utils/prisma.js'

export async function getPrimaryBuildingOrThrow(client = prisma) {
  const building = await buildingRepository.findPrimary(client)
  if (!building) {
    throw new AppError(
      'BUILDING_NOT_FOUND',
      'Ø§Ø·Ù„Ø§Ø¹Ø§Øª Ø³Ø§Ø®ØªÙ…Ø§Ù† ÛŒØ§ÙØª Ù†Ø´Ø¯. Ù„Ø·ÙØ§Ù‹ Ø§Ø¨ØªØ¯Ø§ Seed Ø§ÙˆÙ„ÛŒÙ‡ Ø±Ø§ Ø§Ø¬Ø±Ø§ Ú©Ù†ÛŒØ¯.',
      404
    )
  }
  return building
}

/**
 * ÛŒØ§ÙØªÙ† ÛŒØ§ Ø§ÛŒØ¬Ø§Ø¯ Ø®ÙˆØ¯Ú©Ø§Ø± Ø¯ÙˆØ±Ù‡ Ù…Ø§Ù„ÛŒ Ø´Ù…Ø³ÛŒ Ø¨Ø±Ø§ÛŒ ÛŒÚ© ØªØ§Ø±ÛŒØ® Ù…ÛŒÙ„Ø§Ø¯ÛŒ Ù…Ø´Ø®Øµ.
 * Ø§Ú¯Ø± Ø¯ÙˆØ±Ù‡ Ù…ÙˆØ¬ÙˆØ¯ Ùˆ CLOSED Ø¨Ø§Ø´Ø¯ØŒ Ø®Ø·Ø§ÛŒ PERIOD_CLOSED Ø¨Ø±Ù…ÛŒâ€ŒÚ¯Ø±Ø¯Ø§Ù†Ø¯.
 */
export async function resolveOpenPeriodForDate(buildingId, utcDate, explicitPeriodId = null, client = prisma) {
  let period = null

  if (explicitPeriodId) {
    period = await periodRepository.findById(explicitPeriodId, client)
    if (!period || period.buildingId !== buildingId) {
      throw new AppError('PERIOD_NOT_FOUND', 'Ø¯ÙˆØ±Ù‡ Ù…Ø§Ù„ÛŒ Ø§Ù†ØªØ®Ø§Ø¨â€ŒØ´Ø¯Ù‡ ÛŒØ§ÙØª Ù†Ø´Ø¯.', 404)
    }
  } else {
    const j = toJalaliParts(utcDate)
    if (!j) throw new AppError('INVALID_DATE', 'ØªØ§Ø±ÛŒØ® Ù†Ø§Ù…Ø¹ØªØ¨Ø± Ø§Ø³Øª.', 400)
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
      `Ø¯ÙˆØ±Ù‡ Ù…Ø§Ù„ÛŒ Â«${period.title}Â» Ø¨Ø³ØªÙ‡ Ø´Ø¯Ù‡ Ø§Ø³Øª Ùˆ Ø§Ù…Ú©Ø§Ù† Ø«Ø¨Øª Ù…Ø³ØªÙ‚ÛŒÙ… Ø¯Ø± Ø¢Ù† ÙˆØ¬ÙˆØ¯ Ù†Ø¯Ø§Ø±Ø¯. Ø§Ø² Ø¹Ù…Ù„ÛŒØ§Øª Ø§ØµÙ„Ø§Ø­ÛŒ Ø¯Ø± Ø¯ÙˆØ±Ù‡ Ø¨Ø§Ø² Ø§Ø³ØªÙØ§Ø¯Ù‡ Ú©Ù†ÛŒØ¯.`,
      409
    )
  }

  return period
}
