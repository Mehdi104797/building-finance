import prisma from '../utils/prisma.js'
import { computeSha256 } from '../utils/storage.js'
import { getPrimaryBuildingOrThrow } from './context.service.js'
import {
  parseUnitsExcelBuffer,
  normalizePersianText,
  normalizePhone,
  namesLookSame,
  extractUnitNumber
} from './unit-import.service.js'
import { writeAuditLog } from '../utils/audit.js'
import { todayUtcDateInTehran } from '#shared/utils/jalali.js'

/**
 * استخراج اشخاص یکتا (مالک و ساکن) به همراه ارتباط آن‌ها با واحدها از فایل Excel
 * کاملاً خالص و قابل تست واحد بدون وابستگی به دیتابیس.
 */
export async function parsePersonsFromExcelBuffer(buffer, fileName = 'persons.xlsx') {
  const parsedUnits = await parseUnitsExcelBuffer(buffer, fileName)
  const people = []
  const phoneNameWarnings = []

  function upsertInMemoryPerson(rawName, rawPhone, unitNumber, role) {
    const cleanName = normalizePersianText(rawName)
    if (!cleanName) return
    const phone = normalizePhone(rawPhone)

    // جست‌وجوی شخص مطابق (شماره موبایل یکسان و نام مشابه، یا بدون موبایل با نام دقیقاً یکسان)
    let match = people.find((p) => {
      if (phone && p.phone === phone && namesLookSame(p.fullName, cleanName)) return true
      if (!phone && !p.phone && normalizePersianText(p.fullName).toLowerCase() === cleanName.toLowerCase()) return true
      return false
    })

    if (!match) {
      // اگر شماره موبایل یکسان با یک نام کاملاً متفاوت وجود دارد، هشدار ثبت می‌کنیم اما هر دو را حفظ می‌کنیم
      const samePhoneDifferentName = phone
        ? people.find((p) => p.phone === phone && !namesLookSame(p.fullName, cleanName))
        : null

      const warnings = []
      if (samePhoneDifferentName) {
        const msg = `شماره موبایل ${phone} با «${samePhoneDifferentName.fullName}» مشترک است.`
        warnings.push(msg)
        if (!samePhoneDifferentName.warnings.includes(msg)) {
          samePhoneDifferentName.warnings.push(`شماره موبایل ${phone} با «${cleanName}» مشترک است.`)
        }
        phoneNameWarnings.push(`واحد ${unitNumber}: ${msg}`)
      }

      match = {
        key: `${phone || 'NO_PHONE'}::${people.length + 1}`,
        fullName: cleanName,
        phone,
        links: [],
        warnings
      }
      people.push(match)
    } else if (cleanName.length > match.fullName.length) {
      // نگه‌داشتن نام کامل‌تر (مثلاً «رضا سلمانیان» به جای «سلمانیان»)
      match.fullName = cleanName
    }

    const linkExists = match.links.some((l) => l.unitNumber === unitNumber && l.role === role)
    if (!linkExists) {
      match.links.push({
        unitNumber,
        role,
        roleLabel: role === 'OWNER' ? 'مالک' : 'ساکن'
      })
    }
  }

  for (const row of parsedUnits.rows) {
    if (row.ownerName) {
      upsertInMemoryPerson(row.ownerName, row.ownerPhone, row.unitNumber, 'OWNER')
    }
    if (row.residentName) {
      upsertInMemoryPerson(row.residentName, row.residentPhone, row.unitNumber, 'RESIDENT')
    }
  }

  return {
    fileName,
    sheetName: parsedUnits.sheetName,
    fileSha256: parsedUnits.fileSha256,
    totalUnitsInFile: parsedUnits.totalRows,
    totalPersons: people.length,
    phoneNameWarningsCount: phoneNameWarnings.length,
    rows: people
  }
}

export const personImportService = {
  /**
   * پیش‌نمایش اشخاص یکتا و وضعیت وجود شخص و واحد مرتبط در PostgreSQL
   */
  async previewExcel(buffer, fileName = 'persons.xlsx') {
    const parsed = await parsePersonsFromExcelBuffer(buffer, fileName)

    let dbConnected = false
    let alreadyImported = false
    let existingPersons = []
    let existingUnitNumbers = new Set()

    try {
      const building = await getPrimaryBuildingOrThrow()
      dbConnected = true
      const [dbPersons, dbUnits, prevBatch] = await Promise.all([
        prisma.person.findMany({
          where: { deletedAt: null },
          select: { id: true, fullName: true, phone: true }
        }),
        prisma.unit.findMany({
          where: { buildingId: building.id, deletedAt: null },
          select: { unitNumber: true }
        }),
        prisma.importBatch.findFirst({
          where: { fileSha256: parsed.fileSha256, type: 'PERSONS', status: { in: ['COMPLETED', 'PARTIAL'] } },
          select: { id: true }
        })
      ])
      existingPersons = dbPersons.map((p) => ({
        id: p.id,
        fullName: p.fullName,
        phone: normalizePhone(p.phone),
        normName: normalizePersianText(p.fullName).toLowerCase()
      }))
      existingUnitNumbers = new Set(dbUnits.map((u) => u.unitNumber))
      alreadyImported = Boolean(prevBatch)
    } catch {
      dbConnected = false
    }

    const rows = parsed.rows.map((p) => {
      const match = existingPersons.find((ep) => {
        if (p.phone && ep.phone === p.phone && namesLookSame(ep.fullName, p.fullName)) return true
        if (!p.phone && !ep.phone && ep.normName === normalizePersianText(p.fullName).toLowerCase()) return true
        return false
      })
      const linksWithStatus = p.links.map((l) => ({
        ...l,
        unitExistsInDb: existingUnitNumbers.has(l.unitNumber)
      }))
      return {
        ...p,
        existsInDb: Boolean(match),
        existingPersonId: match?.id || null,
        links: linksWithStatus,
        selected: true
      }
    })

    const totalLinks = rows.reduce((s, r) => s + r.links.length, 0)
    const matchedUnitsCount = rows.reduce((s, r) => s + r.links.filter((l) => l.unitExistsInDb).length, 0)

    return {
      ...parsed,
      dbConnected,
      alreadyImported,
      summary: {
        totalPersons: rows.length,
        newPersonsCount: rows.filter((r) => !r.existsInDb).length,
        existingPersonsCount: rows.filter((r) => r.existsInDb).length,
        totalLinks,
        matchedUnitsCount,
        missingUnitsLinksCount: totalLinks - matchedUnitsCount,
        warningRowsCount: rows.filter((r) => r.warnings.length > 0).length
      },
      rows
    }
  },

  /**
   * ذخیره اتمیک اشخاص و اتصال آن‌ها به واحدهای موجود در دیتابیس
   */
  async commitImport({ fileName = 'persons.xlsx', fileSha256, rows, linkToExistingUnits = true }) {
    const startDate = todayUtcDateInTehran()

    return prisma.$transaction(async (tx) => {
      const building = await getPrimaryBuildingOrThrow(tx)

      const dbUnits = await tx.unit.findMany({
        where: { buildingId: building.id, deletedAt: null },
        select: { id: true, unitNumber: true }
      })
      const unitMap = new Map(dbUnits.map((u) => [u.unitNumber, u]))

      const dbPersons = await tx.person.findMany({
        where: { deletedAt: null },
        select: { id: true, fullName: true, phone: true }
      })
      const personCache = dbPersons.map((p) => ({
        id: p.id,
        fullName: p.fullName,
        phone: normalizePhone(p.phone),
        normName: normalizePersianText(p.fullName).toLowerCase()
      }))

      const batch = await tx.importBatch.create({
        data: {
          type: 'PERSONS',
          fileName,
          fileSha256: (fileSha256 && fileSha256.length === 64) ? fileSha256 : computeSha256(Buffer.from(JSON.stringify(rows))),
          status: 'PREVIEW',
          totalRows: rows.length
        }
      })

      let createdPersons = 0
      let skippedPersons = 0
      let createdParties = 0
      let skippedMissingUnits = 0

      for (const row of rows) {
        const fullName = normalizePersianText(row.fullName)
        if (!fullName) continue
        const phone = normalizePhone(row.phone)
        const normName = fullName.toLowerCase()

        let person = personCache.find((p) => {
          if (phone && p.phone === phone && namesLookSame(p.fullName, fullName)) return true
          if (!phone && !p.phone && p.normName === normName) return true
          return false
        })

        if (!person) {
          const created = await tx.person.create({
            data: { fullName, phone: phone || null },
            select: { id: true, fullName: true, phone: true }
          })
          person = { id: created.id, fullName: created.fullName, phone, normName }
          personCache.push(person)
          createdPersons += 1
        } else {
          skippedPersons += 1
        }

        if (linkToExistingUnits && Array.isArray(row.links)) {
          for (const link of row.links) {
            const unitNumber = extractUnitNumber(link.unitNumber)
            const unit = unitMap.get(unitNumber)
            if (!unit) {
              skippedMissingUnits += 1
              continue
            }
            const role = ['OWNER', 'RESIDENT', 'TENANT', 'REPRESENTATIVE'].includes(link.role) ? link.role : 'RESIDENT'
            const existingParty = await tx.unitParty.findFirst({
              where: {
                unitId: unit.id,
                personId: person.id,
                role,
                endDate: null,
                isActive: true
              }
            })
            if (!existingParty) {
              await tx.unitParty.create({
                data: {
                  unitId: unit.id,
                  personId: person.id,
                  role,
                  startDate,
                  isPrimary: true
                }
              })
              createdParties += 1
            }
          }
        }
      }

      const updatedBatch = await tx.importBatch.update({
        where: { id: batch.id },
        data: {
          status: 'COMPLETED',
          successRows: createdPersons,
          skippedRows: skippedPersons,
          errorRows: 0,
          report: { createdPersons, skippedPersons, createdParties, skippedMissingUnits },
          importedAt: new Date()
        }
      })

      await writeAuditLog(tx, {
        entityType: 'ImportBatch',
        entityId: updatedBatch.id,
        action: 'IMPORT',
        summary: `ورود Excel اشخاص: ${createdPersons} شخص جدید، ${skippedPersons} موجود، ${createdParties} اتصال به واحد`,
        afterData: { createdPersons, skippedPersons, createdParties, skippedMissingUnits }
      })

      return {
        batchId: updatedBatch.id,
        createdPersons,
        skippedPersons,
        createdParties,
        skippedMissingUnits
      }
    }, { timeout: 30000 })
  }
}
