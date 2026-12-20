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
      margin-bottom: 10px;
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
          <p>رسید رسمی دریافت / پرداخت وجه${buildingAddress ? ' — ' + escapeHtml(buildingAddress) : ''}</p>
        </div>
        <div class="header-meta">
          <div>شماره رسید: <strong>${escapeHtml(toPersianDigits(receiptNumber))}</strong></div>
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
          <tr>
            <td class="label">شماره واحد</td>
            <td class="value">${unitNumber ? escapeHtml(toPersianDigits(unitNumber)) : '—'}</td>
            <td class="label">روش پرداخت</td>
            <td class="value">${escapeHtml(methodLabel)}</td>
          </tr>
          <tr>
            <td class="label">شماره پیگیری</td>
            <td class="value" colspan="3">${trackingNumber ? escapeHtml(toPersianDigits(trackingNumber)) : '—'}</td>
          </tr>
        </table>

        <div class="description-box">
          <strong>توضیحات:</strong> ${description ? escapeHtml(description) : '—'}
        </div>

        <div class="signatures">
          <div class="sig-box">
            <div class="sig-area"></div>
            <div>امضای پرداخت‌کننده</div>
          </div>
          <div class="sig-box">
            <div class="sig-area">
              ${stampDataUri ? `<img src="${stampDataUri}" alt="مهر ساختمان" />` : ''}
              ${signatureDataUri ? `<img src="${signatureDataUri}" alt="امضای مدیر" />` : ''}
            </div>
            <div>مهر و امضای دریافت‌کننده / مدیر ساختمان</div>
          </div>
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
