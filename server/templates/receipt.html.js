import { formatMoney, toPersianDigits } from '#shared/utils/money.js'
import { formatJalali } from '#shared/utils/jalali.js'
import { PAYMENT_METHOD_LABELS } from '#shared/constants/index.js'

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * قالب HTML مشترک برای تولید هر دو خروجی PNG و PDF رسید داخلی
 * هیچ منبع خارجی/اینترنتی در این قالب وجود ندارد.
 */
export function buildInternalReceiptHtml({
  buildingName,
  buildingAddress = '',
  buildingPhone = '',
  receiptNumber,
  templateType = 'PAYMENT_RECEIPT',
  issuedAt,
  payerName,
  receiverName,
  amountRial,
  amountInWords,
  subject,
  unitNumber = null,
  paymentMethod = null,
  trackingNumber = null,
  description = '',
  signatories = null,
  lineItems = null,
  footerNote = 'این رسید توسط سامانه مدیریت مالی ساختمان صادر شده است.',
  displayCurrency = 'TOMAN',
  fontCss = '',
  stampDataUri = null,
  signatureDataUri = null
}) {
  const formattedPrimary = formatMoney(amountRial, { currency: displayCurrency })
  const formattedSecondary = displayCurrency === 'TOMAN'
    ? formatMoney(amountRial, { currency: 'RIAL' })
    : formatMoney(amountRial, { currency: 'TOMAN' })
  const methodLabel = paymentMethod ? (PAYMENT_METHOD_LABELS[paymentMethod] || paymentMethod) : '-'
  const dateLabel = formatJalali(issuedAt, { longMonth: true })
  const isExpenseMinutes = templateType === 'EXPENSE_MINUTES'
  const headerSubtitle = isExpenseMinutes
    ? 'صورت‌جلسه هزینه / گواهی خرید و خدمات (فاقد فاکتور رسمی)'
    : 'رسید رسمی دریافت / پرداخت وجه'

  const effectiveSignatories = (Array.isArray(signatories) && signatories.length > 0)
    ? signatories
    : (isExpenseMinutes
        ? [
            { role: 'مدیر ساختمان', name: '', useBuildingStamp: true },
            { role: 'شاهد اول', name: '', useBuildingStamp: false },
            { role: 'شاهد دوم', name: '', useBuildingStamp: false }
          ]
        : [
            { role: 'امضای پرداخت‌کننده', name: payerName || '', useBuildingStamp: false },
            { role: 'مهر و امضای دریافت‌کننده / مدیر ساختمان', name: receiverName || '', useBuildingStamp: true }
          ])

  const itemsList = Array.isArray(lineItems) && lineItems.length > 0 ? lineItems : []

  // فقط فیلدهای پرشده در جدول مشخصات نمایش داده شوند
  const optionalCells = []
  if (unitNumber && String(unitNumber).trim()) {
    optionalCells.push({ label: 'شماره واحد', value: toPersianDigits(unitNumber) })
  }
  if (paymentMethod && methodLabel && methodLabel !== '-') {
    optionalCells.push({ label: 'روش پرداخت', value: methodLabel })
  }
  if (trackingNumber && String(trackingNumber).trim()) {
    optionalCells.push({ label: 'شماره پیگیری', value: toPersianDigits(trackingNumber) })
  }
  const optionalRowsHtml = []
  for (let i = 0; i < optionalCells.length; i += 2) {
    const first = optionalCells[i]
    const second = optionalCells[i + 1]
    if (second) {
      optionalRowsHtml.push(`
          <tr>
            <td class="label">${escapeHtml(first.label)}</td>
            <td class="value">${escapeHtml(first.value)}</td>
            <td class="label">${escapeHtml(second.label)}</td>
            <td class="value">${escapeHtml(second.value)}</td>
          </tr>`)
    } else {
      optionalRowsHtml.push(`
          <tr>
            <td class="label">${escapeHtml(first.label)}</td>
            <td class="value" colspan="3">${escapeHtml(first.value)}</td>
          </tr>`)
    }
  }

  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>رسید ${escapeHtml(receiptNumber)}</title>
  <style>
    ${fontCss}
    @page {
      size: A5 landscape;
      margin: 4mm;
    }
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      font-family: "Vazirmatn", Tahoma, Arial, sans-serif;
      direction: rtl;
      background: #ffffff;
      color: #0f172a;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .page {
      padding: 6px;
      display: flex;
      justify-content: center;
      align-items: flex-start;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .receipt-card {
      width: 100%;
      max-width: 720px;
      border: 1.5px solid #0f766e;
      border-radius: 10px;
      overflow: hidden;
      background: #ffffff;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .header {
      background: #0f766e;
      color: #ffffff;
      padding: 12px 18px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
    }
    .header-title h1 {
      font-size: 16px;
      font-weight: 700;
      margin-bottom: 2px;
    }
    .header-title p {
      font-size: 10.5px;
      opacity: 0.9;
    }
    .header-meta {
      text-align: left;
      font-size: 10.5px;
      line-height: 1.7;
      background: rgba(255, 255, 255, 0.14);
      padding: 5px 10px;
      border-radius: 6px;
      white-space: nowrap;
    }
    .header-meta strong { font-weight: 700; }
    .body {
      padding: 12px 18px;
    }
    .amount-banner {
      background: #eef7f6;
      border: 1px solid #b5ddd8;
      border-radius: 8px;
      padding: 10px 14px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 12px;
      margin-bottom: 10px;
    }
    .amount-label {
      font-size: 10px;
      color: #0b4f4a;
      margin-bottom: 1px;
    }
    .amount-words {
      font-size: 11.5px;
      font-weight: 600;
      color: #0f172a;
    }
    .amount-numbers {
      text-align: left;
      white-space: nowrap;
    }
    .amount-primary {
      font-size: 16px;
      font-weight: 700;
      color: #0f766e;
    }
    .amount-secondary {
      font-size: 10px;
      color: #475569;
      margin-top: 1px;
    }
    .grid {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 10px;
    }
    .grid td {
      border: 1px solid #e2e8f0;
      padding: 6px 10px;
      font-size: 11px;
      vertical-align: top;
    }
    .grid td.label {
      width: 18%;
      background: #f8fafc;
      color: #475569;
      font-weight: 600;
      white-space: nowrap;
    }
    .grid td.value {
      width: 32%;
      color: #0f172a;
      font-weight: 500;
    }
    .description-box {
      border: 1px solid #e2e8f0;
      border-radius: 6px;
      padding: 6px 10px;
      font-size: 10.5px;
      color: #334155;
      background: #f8fafc;
      min-height: 30px;
      margin-bottom: 8px;
      white-space: pre-line;
      line-height: 1.65;
    }
    .items-table {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 8px;
      font-size: 10px;
    }
    .items-table th {
      background: #f1f5f9;
      color: #334155;
      font-weight: 700;
      border: 1px solid #cbd5e1;
      padding: 4px 8px;
      text-align: right;
    }
    .items-table td {
      border: 1px solid #e2e8f0;
      padding: 4px 8px;
      color: #0f172a;
    }
    .items-table td.num {
      text-align: left;
      font-weight: 600;
      white-space: nowrap;
    }
    .sig-name {
      margin-top: 3px;
      font-size: 10px;
      color: #0f172a;
      font-weight: 600;
    }
    .sig-blank {
      margin-top: 4px;
      font-size: 9.5px;
      color: #64748b;
    }
    .signatures {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      padding-top: 4px;
      gap: 20px;
    }
    .sig-box {
      flex: 1;
      text-align: center;
      font-size: 10.5px;
      color: #475569;
    }
    .sig-area {
      height: 52px;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      margin-bottom: 4px;
      border-bottom: 1px dashed #94a3b8;
    }
    .sig-area img {
      max-height: 46px;
      max-width: 100px;
      object-fit: contain;
    }
    .footer {
      border-top: 1px solid #e2e8f0;
      background: #f8fafc;
      padding: 6px 18px;
      display: flex;
      justify-content: space-between;
      font-size: 9.5px;
      color: #64748b;
    }
  </style>
</head>
<body>
  <div class="page">
    <div id="receipt-root" class="receipt-card">
      <div class="header">
        <div class="header-title">
          <h1>${escapeHtml(buildingName)}</h1>
          <p>${escapeHtml(headerSubtitle)}${buildingAddress ? ' — ' + escapeHtml(buildingAddress) : ''}</p>
        </div>
        <div class="header-meta">
          <div>${isExpenseMinutes ? 'شماره سند' : 'شماره رسید'}: <strong>${escapeHtml(toPersianDigits(receiptNumber))}</strong></div>
          <div>تاریخ صدور: <strong>${escapeHtml(dateLabel)}</strong></div>
        </div>
      </div>

      <div class="body">
        <div class="amount-banner">
          <div>
            <div class="amount-label">مبلغ به حروف</div>
            <div class="amount-words">${escapeHtml(amountInWords)}</div>
          </div>
          <div class="amount-numbers">
            <div class="amount-primary">${escapeHtml(formattedPrimary)}</div>
            <div class="amount-secondary">${escapeHtml(formattedSecondary)}</div>
          </div>
        </div>

        <table class="grid">
          <tr>
            <td class="label">پرداخت‌کننده</td>
            <td class="value">${escapeHtml(payerName)}</td>
            <td class="label">دریافت‌کننده</td>
            <td class="value">${escapeHtml(receiverName)}</td>
          </tr>
          <tr>
            <td class="label">بابت</td>
            <td class="value" colspan="3">${escapeHtml(subject)}</td>
          </tr>
          ${optionalRowsHtml.join('')}
        </table>

        ${itemsList.length > 0 ? `
        <table class="items-table">
          <thead>
            <tr>
              <th style="width: 36px; text-align: center;">ردیف</th>
              <th>شرح بابت / ردیف بدهی</th>
              <th style="width: 140px; text-align: left;">مبلغ</th>
            </tr>
          </thead>
          <tbody>
            ${itemsList.map((item, idx) => `
              <tr>
                <td style="text-align: center;">${escapeHtml(toPersianDigits(idx + 1))}</td>
                <td>${escapeHtml(item.title)}</td>
                <td class="num">${escapeHtml(formatMoney(item.amount, { currency: displayCurrency }))}</td>
              </tr>
            `).join('')}
          </tbody>
        </table>
        ` : ''}

        ${description && String(description).trim() ? `
        <div class="description-box">
          <strong>${isExpenseMinutes ? 'شرح کامل خرید / خدمات انجام‌شده:' : 'توضیحات:'}</strong> ${escapeHtml(description)}
        </div>
        ` : ''}

        <div class="signatures">
          ${effectiveSignatories.map((sig) => `
            <div class="sig-box">
              <div class="sig-area">
                ${sig.useBuildingStamp && stampDataUri ? `<img src="${stampDataUri}" alt="مهر ساختمان" />` : ''}
                ${sig.useBuildingStamp && signatureDataUri ? `<img src="${signatureDataUri}" alt="امضای مدیر" />` : ''}
              </div>
              <div style="font-weight: 700; color: #334155;">${escapeHtml(sig.role)}</div>
              ${sig.name && String(sig.name).trim()
                ? `<div class="sig-name">${escapeHtml(sig.name)}</div>`
                : '<div class="sig-blank">نام و امضا: ..............................</div>'}
            </div>
          `).join('')}
        </div>
      </div>

      <div class="footer">
        <span>${escapeHtml(footerNote)}</span>
        <span>${buildingPhone ? 'تلفن تماس: ' + escapeHtml(toPersianDigits(buildingPhone)) : 'رسید داخلی'}</span>
      </div>
    </div>
  </div>
</body>
</html>`
}
