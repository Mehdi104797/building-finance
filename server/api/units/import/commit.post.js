import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../../utils/errors.js'
import { unitImportService } from '../../../services/unit-import.service.js'

const commitRowSchema = z.object({
  rowNumber: z.coerce.number().int().optional(),
  title: z.string().optional().default(''),
  unitNumber: z.string().trim().min(1, 'شماره واحد الزامی است.'),
  floor: z.coerce.number().int().min(-10).max(200).optional().default(1),
  status: z.enum(['ACTIVE', 'VACANT', 'INACTIVE']).default('ACTIVE'),
  areaSqm: z.coerce.number().positive().nullable().optional(),
  parkingCount: z.coerce.number().int().min(0).max(50).default(0),
  storageCount: z.coerce.number().int().min(0).max(50).default(0),
  ownerName: z.string().optional().default(''),
  ownerPhone: z.string().optional().default(''),
  residentName: z.string().optional().default(''),
  residentPhone: z.string().optional().default(''),
  samePersonOwnerAndResident: z.boolean().optional().default(false),
  description: z.string().max(1000).optional().default('')
})

const commitSchema = z.object({
  fileName: z.string().max(255).optional().default('units.xlsx'),
  fileSha256: z.string().length(64).optional(),
  defaultFloor: z.coerce.number().int().min(-10).max(200).default(1),
  ignoreDummyAreaOne: z.boolean().default(true),
  skipExisting: z.boolean().default(true),
  rows: z.array(commitRowSchema).min(1, 'حداقل یک واحد برای ثبت انتخاب کنید.')
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const body = await readBody(event)
  const data = commitSchema.parse(body)
  const result = await unitImportService.commitImport(data)
  setResponseStatus(event, 201)
  return okResponse(result)
}))
