import ExcelJS from 'exceljs'
import prisma from '../utils/prisma.js'
import { computeSha256 } from '../utils/storage.js'
import { getPrimaryBuildingOrThrow } from './context.service.js'
import { writeAuditLog } from '../utils/audit.js'
import { AppError } from '../utils/errors.js'
import { formatMoney, parseBigIntRial } from '../../shared/utils/money.js'
import { formatJalali } from '../../shared/utils/jalali.js'

/**
 * خنثی‌سازی Formula Injection در خروجی Excel
 */
function safeExcelCell(value) {
  if (typeof value === 'string' && /^[=+\-@\t\r]/.test(value)) {
    return `'${value}`
  }
  return value
}

export const excelService = {
  /**
   * تولید فایل Excel راست‌به‌چپ (RTL) از یک مجموعه داده جدولی
   */
  async buildRtlWorkbookBuffer({ sheetName = 'گزارش', title = '', columns, rows }) {
    const workbook = new ExcelJS.Workbook()
    workbook.creator = 'سامانه مدیریت مالی ساختمان'
    workbook.created = new Date()

    const sheet = workbook.addWorksheet(sheetName.slice(0, 31), {
      views: [{ rightToLeft: true }]
    })

    if (title) {
      sheet.mergeCells(1, 1, 1, columns.length)
      const titleCell = sheet.getCell(1, 1)
      titleCell.value = safeExcelCell(title)
      titleCell.font = { name: 'Vazirmatn', size: 14, bold: true, color: { argb: 'FFFFFFFF' } }
      titleCell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0F766E' } }
      titleCell.alignment = { horizontal: 'center', vertical: 'middle' }
      sheet.getRow(1).height = 30
    }

    const headerRowIndex = title ? 2 : 1
    sheet.columns = columns.map((c) => ({ key: c.key, width: c.width || 20 }))
    const headerRow = sheet.getRow(headerRowIndex)
    columns.forEach((c, idx) => {
      const cell = headerRow.getCell(idx + 1)
      cell.value = safeExcelCell(c.header)
      cell.font = { name: 'Vazirmatn', size: 11, bold: true }
      cell.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF7F6' } }
      cell.alignment = { horizontal: 'right', vertical: 'middle' }
      cell.border = {
        top: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        bottom: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        left: { style: 'thin', color: { argb: 'FFCBD5E1' } },
        right: { style: 'thin', color: { argb: 'FFCBD5E1' } }
      }
    })
    headerRow.height = 24

    for (const rowObj of rows) {
      const rowData = columns.map((c) => safeExcelCell(rowObj[c.key] ?? ''))
      const row = sheet.addRow(rowData)
      row.eachCell((cell) => {
        cell.font = { name: 'Vazirmatn', size: 10 }
        cell.alignment = { horizontal: 'right', vertical: 'middle' }
      })
    }

    const arrayBuffer = await workbook.xlsx.writeBuffer()
    return Buffer.from(arrayBuffer)
  },

  /**
   * بررسی و پیش‌نمایش فایل Excel قبل از ورود به دیتابیس
   */
  async previewImport(buffer, type, fileName = 'import.xlsx') {
    const fileSha256 = computeSha256(buffer)
    const alreadyImported = await prisma.importBatch.findFirst({
      where: { fileSha256, type, status: { in: ['COMPLETED', 'PARTIAL'] } }
    })

    const workbook = new ExcelJS.Workbook()
    try {
      await workbook.xlsx.load(buffer)
    } catch {
      throw new AppError('INVALID_EXCEL', 'فایل ارسال‌شده یک فایل معتبر Excel (.xlsx) نیست.', 400)
    }

    const sheet = workbook.worksheets[0]
    if (!sheet) throw new AppError('EMPTY_EXCEL', 'شیت اول فایل Excel خالی است.', 400)

    const headers = []
    sheet.getRow(1).eachCell((cell, colNumber) => {
      headers[colNumber - 1] = String(cell.value ?? '').trim()
    })

    const rows = []
    sheet.eachRow((row, rowNumber) => {
      if (rowNumber === 1) return
      const obj = {}
      let hasAny = false
      headers.forEach((h, idx) => {
        const val = row.getCell(idx + 1).value
        const normalized = val && typeof val === 'object' && 'text' in val ? val.text : (val ?? '')
        if (String(normalized).trim() !== '') hasAny = true
        if (h) obj[h] = normalized
      })
      if (hasAny) rows.push({ rowNumber, data: obj })
    })

    return {
      fileName,
      fileSha256,
      alreadyImported: Boolean(alreadyImported),
      previousBatchId: alreadyImported?.id || null,
      headers: headers.filter(Boolean),
      totalRows: rows.length,
      previewRows: rows.slice(0, 50)
    }
  },

  formatDateCell: (d) => formatJalali(d),
  formatMoneyCell: (v, currency = 'TOMAN') => formatMoney(v, { currency, withUnit: false }),
  parseImportAmount: (v) => parseBigIntRial(v),

  async recordBatch({ type, fileName, fileSha256, status, totalRows, successRows, skippedRows, errorRows, report }) {
    const batch = await prisma.importBatch.create({
      data: {
        type,
        fileName,
        fileSha256,
        status,
        totalRows,
        successRows,
        skippedRows,
        errorRows,
        report,
        importedAt: new Date()
      }
    })
    await writeAuditLog(prisma, {
      entityType: 'ImportBatch',
      entityId: batch.id,
      action: 'IMPORT',
      summary: `ورود Excel (${type}): ${successRows} موفق، ${skippedRows} تکراری، ${errorRows} خطا`
    })
    return batch
  },

  async ensurePrimaryBuilding() {
    return getPrimaryBuildingOrThrow()
  }
}
