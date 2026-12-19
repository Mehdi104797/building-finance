import prisma from '../utils/prisma.js'
import { okResponse } from '../utils/errors.js'
import { todayUtcDateInTehran, formatJalali } from '#shared/utils/jalali.js'

export default defineEventHandler(async () => {
  const today = todayUtcDateInTehran()
  let dbConnected = false
  let dbMessage = 'Ù…ØªØµÙ„'
  let buildingName = null

  try {
    await prisma.$queryRaw`SELECT 1`
    dbConnected = true
    const building = await prisma.building.findFirst({
      where: { deletedAt: null },
      select: { name: true }
    })
    buildingName = building?.name || null
  } catch (err) {
    dbConnected = false
    dbMessage = process.env.DATABASE_URL
      ? 'Ø®Ø·Ø§ Ø¯Ø± Ø§ØªØµØ§Ù„ Ø¨Ù‡ PostgreSQL'
      : 'Ù…ØªØºÛŒØ± DATABASE_URL ØªÙ†Ø¸ÛŒÙ… Ù†Ø´Ø¯Ù‡ Ø§Ø³Øª'
    console.error('[Health] DB check failed:', err?.code || err?.message)
  }

  return okResponse({
    status: dbConnected ? 'healthy' : 'degraded',
    database: {
      connected: dbConnected,
      message: dbMessage
    },
    buildingName,
    todayJalali: formatJalali(today),
    timestamp: new Date().toISOString()
  })
})
