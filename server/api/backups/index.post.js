import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { backupService } from '../../services/backup.service.js'

const createBackupSchema = z.object({
  targetDir: z.string().max(500).optional().nullable()
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const body = await readBody(event).catch(() => ({}))
  const { targetDir } = createBackupSchema.parse(body || {})
  const log = await backupService.createBackup({
    type: 'MANUAL',
    targetDir: targetDir || null
  })
  setResponseStatus(event, 201)
  return okResponse(log)
}))
