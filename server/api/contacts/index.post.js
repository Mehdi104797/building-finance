import { z } from 'zod'
import { handleApiRequest, okResponse } from '../../utils/errors.js'
import { getPrimaryBuildingOrThrow } from '../../services/context.service.js'
import prisma from '../../utils/prisma.js'

const createSchema = z.object({
  fullName: z.string().trim().min(2, 'نام الزامی است.').max(200),
  roleGroup: z.enum(['GUARD', 'BOARD', 'FACILITY', 'CONTRACTOR', 'EMERGENCY', 'OTHER']).default('OTHER'),
  roleTitle: z.string().trim().max(150).optional().nullable(),
  phone: z.string().trim().min(3, 'شماره تماس الزامی است.').max(50),
  secondaryPhone: z.string().trim().max(50).optional().nullable(),
  description: z.string().max(1000).optional().nullable(),
  isPinned: z.boolean().default(false)
})

export default defineEventHandler((event) => handleApiRequest(event, async () => {
  const data = createSchema.parse(await readBody(event))
  const building = await getPrimaryBuildingOrThrow()

  const created = await prisma.importantContact.create({
    data: {
      ...data,
      buildingId: building.id
    }
  })

  setResponseStatus(event, 201)
  return okResponse(created)
}))
