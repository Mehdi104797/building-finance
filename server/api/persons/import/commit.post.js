import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../../utils/errors.js'
import { personImportService } from '../../../services/person-import.service.js'

const linkSchema = z.object({
  unitNumber: z.string().trim().min(1),
  role: z.enum(['OWNER', 'RESIDENT', 'TENANT', 'REPRESENTATIVE'])
})

const commitSchema = z.object({
  fileName: z.string().max(255).optional().default('persons.xlsx'),
  fileSha256: z.string().length(64).optional(),
  linkToExistingUnits: z.boolean().default(true),
  rows: z.array(z.object({
    fullName: z.string().trim().min(1, 'نام شخص الزامی است.'),
    phone: z.string().optional().default(''),
    links: z.array(linkSchema).optional().default([])
  })).min(1, 'حداقل یک شخص برای ذخیره انتخاب کنید.')
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const body = await readBody(event)
  const data = commitSchema.parse(body)
  const result = await personImportService.commitImport(data)
  setResponseStatus(event, 201)
  return okResponse(result)
}))
