import ExcelJS from 'exceljs'
import prisma from '../utils/prisma.js'
import { computeSha256 } from '../utils/storage.js'
import { getPrimaryBuildingOrThrow } from './context.service.js'
import { normalizePersianText } from './unit-import.service.js'
import { writeAuditLog } from '../utils/audit.js'
import { AppError } from '../utils/errors.js'
import { normalizeDigitsToLatin } from '#shared/utils/money.js'

function cellToString(value) {
  if (value === null || value === undefined) return ''
  if (typeof value === 'object') {
    if ('result' in value) return cellToString(value.result)
    if ('richText' in value && Array.isArray(value.richText)) {
      return value.richText.map((t) => t.text || '').join('')
    }
    if ('text' in value) return String(value.text ?? '')
    if (value instanceof Date) return value.toISOString()
  }
  return String(value)
}

/**
 * تبدیل مبلغ «تومان» در فایل اکسل آپارتمانا به «ریال» (BigInt)
 */
function parseTomanToRialBigInt(value) {
  const clean = normalizeDigitsToLatin(cellToString(value)).replace(/[^\d-]/g, '').trim()
  if (!clean || clean === '-') return 0n
  try {
    return BigInt(clean) * 10n
  } catch {
    return 0n
  }
}

export function extractUnitNumber(label) {
  const clean = normalizeDigitsToLatin(normalizePersianText(label)).trim()
  const match = clean.match(/(\d+)/)
  return match ? match[1] : clean
}

/**
 * تجزیه خالص فایل Excel بدهکاران آپارتمانا (debtors_*.xlsx)
 * - طبقه واحد نادیده گرفته می‌شود و روی جدول واحدها اثری ندارد.
 * - هم جمع کل خلاصه و هم ریز اقلام ذخیره می‌شوند و اختلاف احتمالی محاسبه می‌گردد.
 */
export async function parseDebtorsExcelBuffer(buffer, fileName = 'debtors.xlsx') {
  const fileSha256 = computeSha256(buffer)
  const workbook = new ExcelJS.Workbook()
  try {
    await workbook.xlsx.load(buffer)
  } catch {
    throw new AppError('INVALID_EXCEL', 'فایل ارسال‌شده یک فایل معتبر Excel (.xlsx) نیست.', 400)
  }

  const ws = workbook.worksheets[0]
  if (!ws || ws.rowCount < 3) {
    throw new AppError('EMPTY_EXCEL', 'فایل بدهکاران خالی است یا ساختار معتبری ندارد.', 400)
  }

  const units = []
  let cur = null

  for (let r = 1; r <= ws.rowCount; r++) {
    const row = ws.getRow(r)
    const c2 = normalizePersianText(cellToString(row.getCell(2).value))
    const c4 = normalizePersianText(cellToString(row.getCell(4).value))
    const c5 = normalizePersianText(cellToString(row.getCell(5).value))
    const c6 = cellToString(row.getCell(6).value)
    const c7 = cellToString(row.getCell(7).value)
    const c8 = normalizePersianText(cellToString(row.getCell(8).value))
    const c9 = cellToString(row.getCell(9).value)
    const c10 = cellToString(row.getCell(10).value)
    const c11 = cellToString(row.getCell(11).value)
    const c12 = cellToString(row.getCell(12).value).trim()

    // آغاز هر بلوک واحد بدهکار
    if (c4 === 'عنوان شارژها') {
      if (cur && cur.unitLabel) units.push(cur)
      cur = {
        unitLabel: '',
        unitNumber: '',
        residentName: '',
        ownerName: '',
        residentDebt: 0n,
        residentPenalty: 0n,
        ownerDebt: 0n,
        ownerPenalty: 0n,
        totalDebt: 0n,
        itemsSum: 0n,
        discrepancy: 0n,
        hasSummary: false,
        items: []
      }
      continue
    }

    // سطر خلاصه واحد
    if (cur && !cur.hasSummary && c12 !== '' && !c4) {
      cur.residentDebt = parseTomanToRialBigInt(c6)
      cur.residentPenalty = parseTomanToRialBigInt(c7)
      cur.ownerDebt = parseTomanToRialBigInt(c9)
      cur.ownerPenalty = parseTomanToRialBigInt(c10)
      cur.totalDebt = parseTomanToRialBigInt(c12)
      cur.hasSummary = true
      continue
    }

    // رد کردن سطر هدر داخلی ستون‌ها
    if (c2 === 'عنوان واحد' || c4 === 'عنوان شارژ') continue

    // سطرهای ریز بدهی
    if (cur && c4) {
      if (c2 && !cur.unitLabel) {
        cur.unitLabel = c2
        cur.unitNumber = extractUnitNumber(c2)
        cur.residentName = c5 || ''
        cur.ownerName = c8 || ''
      }
      const resDebt = parseTomanToRialBigInt(c6)
      const resPen = parseTomanToRialBigInt(c7)
      const ownDebt = parseTomanToRialBigInt(c9)
      const ownPen = parseTomanToRialBigInt(c10)
      const detailTotal = parseTomanToRialBigInt(c11) || (resDebt + resPen + ownDebt + ownPen)

      cur.items.push({
        title: c4,
        residentDebt: resDebt,
        residentPenalty: resPen,
        ownerDebt: ownDebt,
        ownerPenalty: ownPen,
        detailTotal,
        sortOrder: cur.items.length
      })
    }
  }
  if (cur && cur.unitLabel) units.push(cur)

  if (units.length === 0) {
    throw new AppError('INVALID_DEBTORS_FORMAT', 'هیچ واحد بدهکاری با قالب آپارتمانا در این فایل شناسایی نشد.', 400)
  }

  let totalDebt = 0n
  let totalResidentDebt = 0n
  let totalOwnerDebt = 0n
  let totalPenalty = 0n
  let itemCount = 0
  let mismatchCount = 0

  for (const u of units) {
    u.itemsSum = u.items.reduce((acc, it) => acc + it.detailTotal, 0n)
    if (!u.hasSummary) {
      u.totalDebt = u.itemsSum
    }
    u.discrepancy = u.totalDebt - u.itemsSum
    if (u.discrepancy !== 0n) mismatchCount += 1
    totalDebt += u.totalDebt
    totalResidentDebt += u.residentDebt
    totalOwnerDebt += u.ownerDebt
    totalPenalty += u.residentPenalty + u.ownerPenalty
    itemCount += u.items.length
  }

  return {
    fileName,
    fileSha256,
    summary: {
      unitCount: units.length,
      itemCount,
      mismatchCount,
      totalDebt,
      totalResidentDebt,
      totalOwnerDebt,
      totalPenalty
    },
    units
  }
}

export const debtImportService = {
  async previewExcel(buffer, fileName) {
    const building = await getPrimaryBuildingOrThrow()
    const parsed = await parseDebtorsExcelBuffer(buffer, fileName)
    const existingUnits = await prisma.unit.findMany({
      where: { buildingId: building.id, deletedAt: null },
      select: { id: true, unitNumber: true }
    })
    const unitMap = new Map(existingUnits.map((u) => [extractUnitNumber(u.unitNumber), u]))

    const units = parsed.units.map((u) => ({
      ...u,
      matchedUnitId: unitMap.get(u.unitNumber)?.id || null,
      itemCount: u.items.length
    }))

    return {
      fileName: parsed.fileName,
      fileSha256: parsed.fileSha256,
      summary: {
        ...parsed.summary,
        matchedUnitsCount: units.filter((u) => Boolean(u.matchedUnitId)).length
      },
      units
    }
  },

  async commitExcel(buffer, fileName) {
    const building = await getPrimaryBuildingOrThrow()
    const parsed = await parseDebtorsExcelBuffer(buffer, fileName)

    return prisma.$transaction(async (tx) => {
      const existingUnits = await tx.unit.findMany({
        where: { buildingId: building.id, deletedAt: null },
        select: { id: true, unitNumber: true }
      })
      const unitMap = new Map(existingUnits.map((u) => [extractUnitNumber(u.unitNumber), u.id]))

      // جایگزینی کامل پرونده‌های قبلی با اکسل جدید (بدون تغییر روی جدول واحدها یا تراکنش‌ها)
      await tx.debtSnapshot.deleteMany({ where: { buildingId: building.id } })

      const snapshot = await tx.debtSnapshot.create({
        data: {
          buildingId: building.id,
          fileName: parsed.fileName,
          fileSha256: parsed.fileSha256,
          unitCount: parsed.summary.unitCount,
          itemCount: parsed.summary.itemCount,
          mismatchCount: parsed.summary.mismatchCount,
          totalDebt: parsed.summary.totalDebt,
          totalResidentDebt: parsed.summary.totalResidentDebt,
          totalOwnerDebt: parsed.summary.totalOwnerDebt,
          totalPenalty: parsed.summary.totalPenalty
        }
      })

      for (const u of parsed.units) {
        await tx.unitDebtRecord.create({
          data: {
            snapshotId: snapshot.id,
            unitId: unitMap.get(u.unitNumber) || null,
            unitLabel: u.unitLabel,
            unitNumber: u.unitNumber,
            residentName: u.residentName || null,
            ownerName: u.ownerName || null,
            residentDebt: u.residentDebt,
            residentPenalty: u.residentPenalty,
            ownerDebt: u.ownerDebt,
            ownerPenalty: u.ownerPenalty,
            totalDebt: u.totalDebt,
            itemsSum: u.itemsSum,
            discrepancy: u.discrepancy,
            items: {
              create: u.items.map((it) => ({
                title: it.title,
                residentDebt: it.residentDebt,
                residentPenalty: it.residentPenalty,
                ownerDebt: it.ownerDebt,
                ownerPenalty: it.ownerPenalty,
                detailTotal: it.detailTotal,
                sortOrder: it.sortOrder
              }))
            }
          }
        })
      }

      await writeAuditLog(tx, {
        entityType: 'DebtSnapshot',
        entityId: snapshot.id,
        action: 'IMPORT',
        summary: `به‌روزرسانی پرونده بدهی واحدها از اکسل (${parsed.summary.unitCount} واحد بدهکار)`
      })

      return snapshot
    }, { timeout: 30000 })
  },

  async getCurrentDebts({ search = '', filter = 'ALL' } = {}) {
    const building = await getPrimaryBuildingOrThrow()
    const snapshot = await prisma.debtSnapshot.findFirst({
      where: { buildingId: building.id },
      orderBy: { importedAt: 'desc' }
    })

    if (!snapshot) {
      return { snapshot: null, records: [] }
    }

    const where = {
      snapshotId: snapshot.id,
      ...(filter === 'RESIDENT' ? { residentDebt: { gt: 0n } } : {}),
      ...(filter === 'OWNER' ? { ownerDebt: { gt: 0n } } : {}),
      ...(filter === 'MISMATCH' ? { discrepancy: { not: 0n } } : {})
    }

    if (search && search.trim()) {
      const q = search.trim()
      where.OR = [
        { unitNumber: { contains: normalizeDigitsToLatin(q), mode: 'insensitive' } },
        { unitLabel: { contains: q, mode: 'insensitive' } },
        { residentName: { contains: q, mode: 'insensitive' } },
        { ownerName: { contains: q, mode: 'insensitive' } }
      ]
    }

    const records = await prisma.unitDebtRecord.findMany({
      where,
      include: {
        items: { orderBy: { sortOrder: 'asc' } }
      }
    })

    // مرتب‌سازی عددی بر اساس شماره واحد
    records.sort((a, b) => {
      const na = parseInt(a.unitNumber, 10)
      const nb = parseInt(b.unitNumber, 10)
      if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb
      return a.unitNumber.localeCompare(b.unitNumber, 'fa')
    })

    return { snapshot, records }
  }
}
