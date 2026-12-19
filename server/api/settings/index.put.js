import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import prisma from '../../utils/prisma.js'
import { writeAuditLog } from '../../utils/audit.js'

const updateSchema = z.object({
  settings: z.array(z.object({
    key: z.string().min(1).max(100),
    value: z.string().max(1000)
  }))
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const body = await readBody(event)
  const { settings } = updateSchema.parse(body)
  const building = await getPrimaryBuildingOrThrow()

  const updated = await prisma.$transaction(async (tx) => {
    const out = []
    for (const s of settings) {
      const row = await tx.appSetting.upsert({
        where: { buildingId_key: { buildingId: building.id, key: s.key } },
        update: { value: s.value },
        create: { buildingId: building.id, key: s.key, value: s.value }
      })
      out.push(row)
    }
    await writeAuditLog(tx, {
      entityType: 'AppSetting',
      entityId: building.id,
      action: 'UPDATE',
      summary: `به‌روزرسانی ${settings.length} تنظیم سامانه`
    })
    return out
  })

  return okResponse(updated)
}))
