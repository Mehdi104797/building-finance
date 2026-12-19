import prisma from '../utils/prisma.js'
import { ensureStorageDirs } from '../utils/storage.js'

export default defineNitroPlugin(async (nitroApp) => {
  try {
    await ensureStorageDirs()
  } catch (err) {
    console.warn('[Storage] ایجاد خودکار پوشه‌های storage ناموفق بود:', err?.message)
  }

  nitroApp.hooks.hook('close', async () => {
    await prisma.$disconnect()
  })
})
