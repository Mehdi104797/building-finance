import ExcelJS from 'exceljs'
import prisma from '../utils/prisma.js'
import { computeSha256 } from '../utils/storage.js'
import { getPrimaryBuildingOrThrow } from './context.service.js'
import { writeAuditLog } from '../utils/audit.js'
import { AppError } from '../utils/errors.js'
import { normalizeDigitsToLatin } from '#shared/utils/money.js'
import { todayUtcDateInTehran } from '#shared/utils/jalali.js'

/**
 * نرمال‌سازی حروف عربی به فارسی و حذف فاصله‌های اضافی برای تطابق دقیق ستون‌ها و نام‌ها
 */
export function normalizePersianText(input) {
  return String(input ?? '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/[\u200c\u200e\u200f\ufeff]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function normalizePhone(input) {
  const digits = normalizeDigitsToLatin(String(input ?? '')).replace(/[^\d]/g, '')
  if (!digits) return ''
  // تبدیل 98912... به 0912... یا 912... به 0912...
  if (digits.length === 12 && digits.startsWith('98')) return `0${digits.slice(2)}`
  if (digits.length === 10 && digits.startsWith('9')) return `0${digits}`
  return digits
}

export function extractUnitNumber(titleRaw) {
  const clean = normalizeDigitsToLatin(normalizePersianText(titleRaw))
  // اگر شکل «واحد 12» یا «Unit 12» باشد عدد را استخراج می‌کنیم
  const match = clean.match(/^(?:واحد|unit)\s*[-:]?\s*(.+)$/i)
  if (match && match[1]) return match[1].trim()
  return clean
}

function mapUnitStatus(statusRaw) {
  const norm = normalizePersianText(statusRaw)
  if (!norm) return 'ACTIVE'
  if (norm.includes('خالی') || norm.toLowerCase() === 'vacant') return 'VACANT'
  if (norm.includes('غیرفعال') || norm.toLowerCase() === 'inactive') return 'INACTIVE'
  return 'ACTIVE'
}

function cellToString(value) {
  if (value === null || value === undefined) return ''
  if (typeof value === 'object') {
    if ('result' in value) return cellToString(value.result)
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((t) => t.text || '').join('')
    }
    if ('text' in value) return String(value.text ?? '')
    if (value instanceof Date) return value.toISOString().slice(0, 10)
  }
  return String(value)
}

function parseOptionalInt(raw, fallback = 0) {
  const digits = normalizeDigitsToLatin(String(raw ?? '')).replace(/[^\d-]/g, '')
  if (!digits) return fallback
  const n = Number(digits)
  return Number.isInteger(n) && n >= 0 ? n : fallback
}

function parseOptionalDecimal(raw) {
  const norm = normalizeDigitsToLatin(String(raw ?? '')).replace(/[,٬\s]/g, '')
  if (!norm) return null
  const n = Number(norm)
  return Number.isFinite(n) && n > 0 ? n : null
}

// نگاشت منعطف سرستون‌های فارسی/انگلیسی فایل گزارش واحدها
const COLUMN_ALIASES = {
  title: ['عنوان', 'شماره واحد', 'واحد', 'نام واحد', 'title', 'unit', 'unitnumber'],
  ownerName: ['نام مالک', 'مالک', 'owner', 'ownername'],
  ownerPhone: ['موبایل مالک', 'تلفن مالک', 'شماره مالک', 'ownerphone'],
  residentName: ['نام ساکن', 'ساکن', 'نام مستاجر', 'مستاجر', 'resident', 'residentname'],
  residentPhone: ['موبایل ساکن', 'تلفن ساکن', 'شماره ساکن', 'موبایل مستاجر', 'residentphone'],
  status: ['وضعیت واحد', 'وضعیت', 'status'],
  block: ['بلوک', 'ساختمان', 'block'],
  areaSqm: ['متراژ', 'مساحت', 'area', 'areasqm'],
  occupantsCount: ['تعداد افراد', 'تعداد نفرات', 'نفرات', 'occupants'],
  parkingCount: ['تعداد پارکینگ', 'پارکینگ', 'parking'],
  storageCount: ['تعداد انباری', 'انباری', 'storage'],
  floor: ['طبقه', 'floor'],
  description: ['توضیحات', 'description']
}

function resolveHeaderMap(headerRowValues) {
  const map = {}
  headerRowValues.forEach((rawHeader, colIdx) => {
    const norm = normalizePersianText(rawHeader).toLowerCase()
    if (!norm) return
    for (const [field, aliases] of Object.entries(COLUMN_ALIASES)) {
      if (map[field] !== undefined) continue
      if (aliases.some((a) => normalizePersianText(a).toLowerCase() === norm)) {
        map[field] = colIdx
        break
      }
    }
  })
  return map
}

export function namesLookSame(nameA, nameB) {
  const a = normalizePersianText(nameA).toLowerCase()
  const b = normalizePersianText(nameB).toLowerCase()
  if (!a || !b) return false
  if (a === b) return true
  // حذف پیشوندهای رایج مانند «آقای»، «خانم»
  const stripHonorific = (s) => s.replace(/^(آقای|اقای|خانم|دکتر|مهندس|سید)\s+/i, '').trim()
  const sa = stripHonorific(a)
  const sb = stripHonorific(b)
  if (!sa || !sb) return false
  return sa === sb || sa.includes(sb) || sb.includes(sa)
}

/**
 * تجزیه خالص فایل Excel گزارش واحدها (بدون وابستگی به دیتابیس؛ مناسب پیش‌نمایش و تست واحد)
 */
export async function parseUnitsExcelBuffer(buffer, fileName = 'units.xlsx') {
  const fileSha256 = computeSha256(buffer)
  const workbook = new ExcelJS.Workbook()
  try {
    await workbook.xlsx.load(buffer)
  } catch {
    throw new AppError('INVALID_EXCEL', 'فایل ارسال‌شده یک فایل معتبر Excel (.xlsx) نیست.', 400)
  }

  const sheet = workbook.worksheets.find((s) => normalizePersianText(s.name).includes('واحد')) || workbook.worksheets[0]
  if (!sheet || sheet.rowCount < 2) {
    throw new AppError('EMPTY_EXCEL', 'فایل Excel خالی است یا ردیف داده‌ای ندارد.', 400)
  }

  const headerValues = []
  const maxCol = sheet.columnCount || 15
  const headerRow = sheet.getRow(1)
  for (let c = 1; c <= maxCol; c++) {
    headerValues.push(cellToString(headerRow.getCell(c).value))
  }

  const headerMap = resolveHeaderMap(headerValues)
  if (headerMap.title === undefined) {
    throw new AppError(
      'MISSING_UNIT_COLUMN',
      'ستون «عنوان» یا «شماره واحد» در ردیف اول فایل Excel یافت نشد.',
      400,
      { detectedHeaders: headerValues.filter(Boolean) }
    )
  }

  const rows = []
  const seenUnitNumbers = new Set()
  const globalWarnings = []
  const nonEmptyAreas = new Set()

  for (let r = 2; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r)
    const get = (field) => (headerMap[field] !== undefined ? cellToString(row.getCell(headerMap[field] + 1).value).trim() : '')

    const rawTitle = get('title')
    if (!rawTitle) continue

    const unitNumber = extractUnitNumber(rawTitle)
    const ownerName = normalizePersianText(get('ownerName'))
    const ownerPhone = normalizePhone(get('ownerPhone'))
    const residentName = normalizePersianText(get('residentName'))
    const residentPhone = normalizePhone(get('residentPhone'))
    const statusRaw = get('status')
    const status = mapUnitStatus(statusRaw)
    const block = normalizePersianText(get('block'))
    const areaSqm = parseOptionalDecimal(get('areaSqm'))
    const occupantsCount = parseOptionalInt(get('occupantsCount'), null)
    const parkingCount = parseOptionalInt(get('parkingCount'), 0)
    const storageCount = parseOptionalInt(get('storageCount'), 0)
    const floorRaw = get('floor')
    const floor = floorRaw ? parseOptionalInt(floorRaw, 1) : 1
    const description = normalizePersianText(get('description'))

    if (areaSqm !== null) nonEmptyAreas.add(areaSqm)

    const warnings = []
    let duplicateInFile = false
    if (seenUnitNumbers.has(unitNumber)) {
      duplicateInFile = true
      warnings.push(`شماره واحد «${unitNumber}» در داخل فایل تکراری است.`)
    } else {
      seenUnitNumbers.add(unitNumber)
    }

    // بررسی نسبت مالک و ساکن
    let samePersonOwnerAndResident = false
    if (ownerName && residentName) {
      const samePhone = ownerPhone && residentPhone && ownerPhone === residentPhone
      if (samePhone && namesLookSame(ownerName, residentName)) {
        samePersonOwnerAndResident = true
      } else if (samePhone && !namesLookSame(ownerName, residentName)) {
        warnings.push('شماره موبایل مالک و ساکن یکسان است اما نام‌ها متفاوت‌اند؛ هر دو شخص جداگانه ثبت می‌شوند.')
      } else if (!ownerPhone && !residentPhone && namesLookSame(ownerName, residentName)) {
        samePersonOwnerAndResident = true
      }
    }

    const fullerOwnerName = samePersonOwnerAndResident && residentName.length > ownerName.length
      ? residentName
      : ownerName

    const notesParts = []
    if (block) notesParts.push(`بلوک: ${block}`)
    if (occupantsCount !== null) notesParts.push(`تعداد افراد: ${occupantsCount}`)
    if (description) notesParts.push(description)

    rows.push({
      rowNumber: r,
      title: rawTitle,
      unitNumber,
      floor,
      hasExplicitFloor: Boolean(floorRaw),
      status,
      statusLabel: status === 'VACANT' ? 'خالی' : (status === 'INACTIVE' ? 'غیرفعال' : 'فعال'),
      block,
      areaSqm,
      occupantsCount,
      parkingCount,
      storageCount,
      ownerName: fullerOwnerName,
      ownerPhone,
      residentName: samePersonOwnerAndResident ? fullerOwnerName : residentName,
      residentPhone: samePersonOwnerAndResident ? (ownerPhone || residentPhone) : residentPhone,
      samePersonOwnerAndResident,
      description: notesParts.join(' | '),
      duplicateInFile,
      warnings
    })
  }

  const allAreasAreOne = nonEmptyAreas.size === 1 && nonEmptyAreas.has(1)
  if (allAreasAreOne && rows.length > 1) {
    globalWarnings.push('مقدار ستون «متراژ» در تمام ردیف‌ها عدد ۱ است (احتمالاً مقدار پیش‌فرض فایل مبدا). می‌توانید متراژ را هنگام ذخیره خالی بگذارید تا بعداً اصلاح کنید.')
  }

  const hasExplicitFloors = rows.some((r) => r.hasExplicitFloor)
  if (!hasExplicitFloors && rows.length > 0) {
    globalWarnings.push('ستون «طبقه» در فایل وجود ندارد؛ می‌توانید طبقه پیش‌فرض را انتخاب کنید یا بعداً ویرایش نمایید.')
  }

  return {
    fileName,
    sheetName: sheet.name,
    fileSha256,
    detectedHeaders: headerValues.filter(Boolean),
    totalRows: rows.length,
    allAreasAreOne,
    hasExplicitFloors,
    globalWarnings,
    rows
  }
}

export const unitImportService = {
  /**
   * پیش‌نمایش هوشمند فایل Excel همراه تطابق با دیتابیس (اگر دیتابیس متصل باشد)
   */
  async previewExcel(buffer, fileName = 'units.xlsx') {
    const parsed = await parseUnitsExcelBuffer(buffer, fileName)

    let dbConnected = false
    let alreadyImported = false
    let previousBatchId = null
    let existingUnitNumbers = new Set()

    try {
      const building = await getPrimaryBuildingOrThrow()
      dbConnected = true
      const [existingUnits, prevBatch] = await Promise.all([
        prisma.unit.findMany({
          where: { buildingId: building.id, deletedAt: null },
          select: { unitNumber: true }
        }),
        prisma.importBatch.findFirst({
          where: { fileSha256: parsed.fileSha256, type: 'UNITS', status: { in: ['COMPLETED', 'PARTIAL'] } },
          select: { id: true }
        })
      ])
      existingUnitNumbers = new Set(existingUnits.map((u) => u.unitNumber))
      alreadyImported = Boolean(prevBatch)
      previousBatchId = prevBatch?.id || null
    } catch {
      // اگر دیتابیس هنوز متصل نباشد پیش‌نمایش همچنان نمایش داده می‌شود تا کاربر ساختار را ببیند
      dbConnected = false
    }

    const rows = parsed.rows.map((r) => {
      const existsInDb = existingUnitNumbers.has(r.unitNumber)
      return {
        ...r,
        existsInDb,
        selected: !existsInDb && !r.duplicateInFile
      }
    })

    // شمارش اشخاص یکتای داخل فایل برای نمایش خلاصه
    const uniquePersonKeys = new Set()
    for (const r of rows) {
      if (r.ownerName) uniquePersonKeys.add(`${r.ownerPhone || 'NO_PHONE'}::${normalizePersianText(r.ownerName).toLowerCase()}`)
      if (r.residentName && !r.samePersonOwnerAndResident) {
        uniquePersonKeys.add(`${r.residentPhone || 'NO_PHONE'}::${normalizePersianText(r.residentName).toLowerCase()}`)
      }
    }

    return {
      ...parsed,
      dbConnected,
      alreadyImported,
      previousBatchId,
      summary: {
        totalRows: rows.length,
        newUnitsCount: rows.filter((r) => !r.existsInDb && !r.duplicateInFile).length,
        existingUnitsCount: rows.filter((r) => r.existsInDb).length,
        duplicateInFileCount: rows.filter((r) => r.duplicateInFile).length,
        vacantCount: rows.filter((r) => r.status === 'VACANT').length,
        warningRowsCount: rows.filter((r) => r.warnings.length > 0).length,
        uniquePersonsCount: uniquePersonKeys.size
      },
      rows
    }
  },

  /**
   * ذخیره اتمیک واحدها، اشخاص یکتاسازی‌شده و ارتباط مالک/ساکن درون Prisma Transaction
   */
  async commitImport({
    fileName = 'units.xlsx',
    fileSha256,
    defaultFloor = 1,
    ignoreDummyAreaOne = true,
    skipExisting = true,
    rows
  }) {
    const startDate = todayUtcDateInTehran()

    return prisma.$transaction(async (tx) => {
      const building = await getPrimaryBuildingOrThrow(tx)

      const existingUnits = await tx.unit.findMany({
        where: { buildingId: building.id, deletedAt: null },
        select: { id: true, unitNumber: true }
      })
      const existingUnitMap = new Map(existingUnits.map((u) => [u.unitNumber, u]))

      // کش محلی اشخاص برای جلوگیری از کوئری و درج تکراری
      const existingPersons = await tx.person.findMany({
        where: { deletedAt: null },
        select: { id: true, fullName: true, phone: true }
      })
      const personCache = existingPersons.map((p) => ({
        id: p.id,
        fullName: p.fullName,
        normName: normalizePersianText(p.fullName).toLowerCase(),
        phone: normalizePhone(p.phone)
      }))

      let createdPersons = 0
      async function findOrCreatePerson(fullNameRaw, phoneRaw) {
        const fullName = normalizePersianText(fullNameRaw)
        if (!fullName) return null
        const phone = normalizePhone(phoneRaw)
        const normName = fullName.toLowerCase()

        let found = personCache.find((p) => {
          if (phone && p.phone === phone && namesLookSame(p.fullName, fullName)) return true
          if (!phone && !p.phone && p.normName === normName) return true
          return false
        })

        if (found) {
          // اگر نام جدید کامل‌تر است فقط اگر تلفن یکسان است، اطلاعات موجود را حفظ می‌کنیم
          return found
        }

        const created = await tx.person.create({
          data: {
            fullName,
            phone: phone || null
          },
          select: { id: true, fullName: true, phone: true }
        })
        createdPersons += 1
        found = {
          id: created.id,
          fullName: created.fullName,
          normName,
          phone
        }
        personCache.push(found)
        return found
      }

      let createdUnits = 0
      let skippedUnits = 0
      let createdParties = 0
      const errors = []

      const batch = await tx.importBatch.create({
        data: {
          type: 'UNITS',
          fileName,
          fileSha256: (fileSha256 && fileSha256.length === 64) ? fileSha256 : computeSha256(Buffer.from(JSON.stringify(rows))),
          status: 'PREVIEW',
          totalRows: rows.length
        }
      })

      for (const row of rows) {
        const unitNumber = extractUnitNumber(row.unitNumber || row.title)
        if (!unitNumber) {
          errors.push({ rowNumber: row.rowNumber, message: 'شماره واحد خالی است.' })
          continue
        }

        if (existingUnitMap.has(unitNumber)) {
          if (skipExisting) {
            skippedUnits += 1
            continue
          }
        }

        const areaVal = (ignoreDummyAreaOne && Number(row.areaSqm) === 1) ? null : (row.areaSqm ?? null)
        const parsedFloor = Number(row.floor)
        const floorVal = Number.isInteger(parsedFloor) && parsedFloor >= -10 ? parsedFloor : Number(defaultFloor)

        let unit = existingUnitMap.get(unitNumber)
        if (!unit) {
          unit = await tx.unit.create({
            data: {
              buildingId: building.id,
              unitNumber,
              floor: Number.isInteger(floorVal) ? floorVal : 1,
              areaSqm: areaVal,
              parkingCount: parseOptionalInt(row.parkingCount, 0),
              storageCount: parseOptionalInt(row.storageCount, 0),
              status: ['ACTIVE', 'VACANT', 'INACTIVE'].includes(row.status) ? row.status : 'ACTIVE',
              ownerName: normalizePersianText(row.ownerName) || null,
              ownerPhone: normalizePhone(row.ownerPhone) || null,
              residentName: normalizePersianText(row.residentName) || null,
              residentPhone: normalizePhone(row.residentPhone) || null,
              description: row.description || null
            },
            select: { id: true, unitNumber: true }
          })
          existingUnitMap.set(unitNumber, unit)
          createdUnits += 1
        } else {
          skippedUnits += 1
          continue
        }

        // ثبت مالک
        if (row.ownerName) {
          const owner = await findOrCreatePerson(row.ownerName, row.ownerPhone)
          if (owner) {
            await tx.unitParty.create({
              data: {
                unitId: unit.id,
                personId: owner.id,
                role: 'OWNER',
                startDate,
                isPrimary: true
              }
            })
            createdParties += 1

            // اگر مالک و ساکن یک نفر هستند، نقش RESIDENT هم متصل شود
            if (row.samePersonOwnerAndResident) {
              await tx.unitParty.create({
                data: {
                  unitId: unit.id,
                  personId: owner.id,
                  role: 'RESIDENT',
                  startDate,
                  isPrimary: true
                }
              })
              createdParties += 1
            }
          }
        }

        // ثبت ساکن جداگانه
        if (row.residentName && !row.samePersonOwnerAndResident) {
          const resident = await findOrCreatePerson(row.residentName, row.residentPhone)
          if (resident) {
            await tx.unitParty.create({
              data: {
                unitId: unit.id,
                personId: resident.id,
                role: 'RESIDENT',
                startDate,
                isPrimary: true
              }
            })
            createdParties += 1
          }
        }
      }

      // به‌روزرسانی تعداد کل واحدهای فعال ساختمان
      const totalActiveUnits = await tx.unit.count({
        where: { buildingId: building.id, deletedAt: null }
      })
      await tx.building.update({
        where: { id: building.id },
        data: { unitsCount: totalActiveUnits }
      })

      const finalStatus = errors.length === 0 ? 'COMPLETED' : (createdUnits > 0 ? 'PARTIAL' : 'FAILED')
      const updatedBatch = await tx.importBatch.update({
        where: { id: batch.id },
        data: {
          status: finalStatus,
          successRows: createdUnits,
          skippedRows: skippedUnits,
          errorRows: errors.length,
          report: { createdUnits, skippedUnits, createdPersons, createdParties, errors },
          importedAt: new Date()
        }
      })

      await writeAuditLog(tx, {
        entityType: 'ImportBatch',
        entityId: updatedBatch.id,
        action: 'IMPORT',
        summary: `ورود Excel واحدها: ${createdUnits} واحد جدید، ${createdPersons} شخص، ${createdParties} ارتباط مالک/ساکن، ${skippedUnits} تکراری`,
        afterData: { createdUnits, skippedUnits, createdPersons, createdParties, errorsCount: errors.length }
      })

      return {
        batchId: updatedBatch.id,
        status: finalStatus,
        createdUnits,
        skippedUnits,
        createdPersons,
        createdParties,
        errorRows: errors.length,
        errors
      }
    }, { timeout: 30000 })
  }
}
