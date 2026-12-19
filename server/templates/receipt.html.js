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
 * Ù‚Ø§Ù„Ø¨ HTML Ù…Ø´ØªØ±Ú© Ø¨Ø±Ø§ÛŒ ØªÙˆÙ„ÛŒØ¯ Ù‡Ø± Ø¯Ùˆ Ø®Ø±ÙˆØ¬ÛŒ PNG Ùˆ PDF Ø±Ø³ÛŒØ¯ Ø¯Ø§Ø®Ù„ÛŒ
 * Ù‡ÛŒÚ† Ù…Ù†Ø¨Ø¹ Ø®Ø§Ø±Ø¬ÛŒ/Ø§ÛŒÙ†ØªØ±Ù†ØªÛŒ Ø¯Ø± Ø§ÛŒÙ† Ù‚Ø§Ù„Ø¨ ÙˆØ¬ÙˆØ¯ Ù†Ø¯Ø§Ø±Ø¯.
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
  footerNote = 'Ø§ÛŒÙ† Ø±Ø³ÛŒØ¯ ØªÙˆØ³Ø· Ø³Ø§Ù…Ø§Ù†Ù‡ Ù…Ø¯ÛŒØ±ÛŒØª Ù…Ø§Ù„ÛŒ Ø³Ø§Ø®ØªÙ…Ø§Ù† ØµØ§Ø¯Ø± Ø´Ø¯Ù‡ Ø§Ø³Øª.',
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
  <title>Ø±Ø³ÛŒØ¯ ${escapeHtml(receiptNumber)}</title>
  <style>
    ${fontCss}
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
      padding: 16px;
      display: flex;
      justify-content: center;
      align-items: center;
    }
    .receipt-card {
      width: 100%;
      max-width: 780px;
      border: 2px solid #0f766e;
      border-radius: 12px;
      overflow: hidden;
      background: #ffffff;
    }
    .header {
      background: #0f766e;
      color: #ffffff;
      padding: 18px 24px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
    }
    .header-title h1 {
      font-size: 20px;
      font-weight: 700;
      margin-bottom: 4px;
    }
    .header-title p {
      font-size: 12px;
      opacity: 0.9;
    }
    .header-meta {
      text-align: left;
      font-size: 12px;
      line-height: 1.9;
      background: rgba(255, 255, 255, 0.14);
      padding: 8px 14px;
      border-radius: 8px;
      white-space: nowrap;
    }
    .header-meta strong { font-weight: 700; }
    .body {
      padding: 20px 24px;
    }
    .amount-banner {
      background: #eef7f6;
      border: 1px solid #b5ddd8;
      border-radius: 10px;
      padding: 14px 18px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      gap: 16px;
      margin-bottom: 18px;
    }
    .amount-label {
      font-size: 12px;
      color: #0b4f4a;
      margin-bottom: 2px;
    }
    .amount-words {
      font-size: 13px;
      font-weight: 600;
      color: #0f172a;
    }
    .amount-numbers {
      text-align: left;
      white-space: nowrap;
    }
    .amount-primary {
      font-size: 20px;
      font-weight: 700;
      color: #0f766e;
    }
    .amount-secondary {
      font-size: 11px;
      color: #475569;
      margin-top: 2px;
    }
    .grid {
      width: 100%;
      border-collapse: collapse;
      margin-bottom: 14px;
    }
    .grid td {
      border: 1px solid #e2e8f0;
      padding: 10px 12px;
      font-size: 13px;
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
      border-radius: 8px;
      padding: 10px 12px;
      font-size: 12.5px;
      color: #334155;
      background: #f8fafc;
      min-height: 44px;
      margin-bottom: 18px;
    }
    .signatures {
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
      padding-top: 8px;
      gap: 24px;
    }
    .sig-box {
      flex: 1;
      text-align: center;
      font-size: 12px;
      color: #475569;
    }
    .sig-area {
      height: 68px;
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 12px;
      margin-bottom: 6px;
      border-bottom: 1px dashed #94a3b8;
    }
    .sig-area img {
      max-height: 60px;
      max-width: 120px;
      object-fit: contain;
    }
    .footer {
      border-top: 1px solid #e2e8f0;
      background: #f8fafc;
      padding: 10px 24px;
      display: flex;
      justify-content: space-between;
      font-size: 11px;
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
          <p>Ø±Ø³ÛŒØ¯ Ø±Ø³Ù…ÛŒ Ø¯Ø±ÛŒØ§ÙØª / Ù¾Ø±Ø¯Ø§Ø®Øª ÙˆØ¬Ù‡${buildingAddress ? ' â€” ' + escapeHtml(buildingAddress) : ''}</p>
        </div>
        <div class="header-meta">
          <div>Ø´Ù…Ø§Ø±Ù‡ Ø±Ø³ÛŒØ¯: <strong>${escapeHtml(toPersianDigits(receiptNumber))}</strong></div>
          <div>ØªØ§Ø±ÛŒØ® ØµØ¯ÙˆØ±: <strong>${escapeHtml(dateLabel)}</strong></div>
        </div>
      </div>

      <div class="body">
        <div class="amount-banner">
          <div>
            <div class="amount-label">Ù…Ø¨Ù„Øº Ø¨Ù‡ Ø­Ø±ÙˆÙ</div>
            <div class="amount-words">${escapeHtml(amountInWords)}</div>
          </div>
          <div class="amount-numbers">
            <div class="amount-primary">${escapeHtml(formattedPrimary)}</div>
            <div class="amount-secondary">${escapeHtml(formattedSecondary)}</div>
          </div>
        </div>

        <table class="grid">
          <tr>
            <td class="label">Ù¾Ø±Ø¯Ø§Ø®Øªâ€ŒÚ©Ù†Ù†Ø¯Ù‡</td>
            <td class="value">${escapeHtml(payerName)}</td>
            <td class="label">Ø¯Ø±ÛŒØ§ÙØªâ€ŒÚ©Ù†Ù†Ø¯Ù‡</td>
            <td class="value">${escapeHtml(receiverName)}</td>
          </tr>
          <tr>
            <td class="label">Ø¨Ø§Ø¨Øª</td>
            <td class="value" colspan="3">${escapeHtml(subject)}</td>
          </tr>
          <tr>
            <td class="label">Ø´Ù…Ø§Ø±Ù‡ ÙˆØ§Ø­Ø¯</td>
            <td class="value">${unitNumber ? escapeHtml(toPersianDigits(unitNumber)) : 'â€”'}</td>
            <td class="label">Ø±ÙˆØ´ Ù¾Ø±Ø¯Ø§Ø®Øª</td>
            <td class="value">${escapeHtml(methodLabel)}</td>
          </tr>
          <tr>
            <td class="label">Ø´Ù…Ø§Ø±Ù‡ Ù¾ÛŒÚ¯ÛŒØ±ÛŒ</td>
            <td class="value" colspan="3">${trackingNumber ? escapeHtml(toPersianDigits(trackingNumber)) : 'â€”'}</td>
          </tr>
        </table>

        <div class="description-box">
          <strong>ØªÙˆØ¶ÛŒØ­Ø§Øª:</strong> ${description ? escapeHtml(description) : 'â€”'}
        </div>

        <div class="signatures">
          <div class="sig-box">
            <div class="sig-area"></div>
            <div>Ø§Ù…Ø¶Ø§ÛŒ Ù¾Ø±Ø¯Ø§Ø®Øªâ€ŒÚ©Ù†Ù†Ø¯Ù‡</div>
          </div>
          <div class="sig-box">
            <div class="sig-area">
              ${stampDataUri ? `<img src="${stampDataUri}" alt="Ù…Ù‡Ø± Ø³Ø§Ø®ØªÙ…Ø§Ù†" />` : ''}
              ${signatureDataUri ? `<img src="${signatureDataUri}" alt="Ø§Ù…Ø¶Ø§ÛŒ Ù…Ø¯ÛŒØ±" />` : ''}
            </div>
            <div>Ù…Ù‡Ø± Ùˆ Ø§Ù…Ø¶Ø§ÛŒ Ø¯Ø±ÛŒØ§ÙØªâ€ŒÚ©Ù†Ù†Ø¯Ù‡ / Ù…Ø¯ÛŒØ± Ø³Ø§Ø®ØªÙ…Ø§Ù†</div>
          </div>
        </div>
      </div>

      <div class="footer">
        <span>${escapeHtml(footerNote)}</span>
        <span>${buildingPhone ? 'ØªÙ„ÙÙ† ØªÙ…Ø§Ø³: ' + escapeHtml(toPersianDigits(buildingPhone)) : 'Ø±Ø³ÛŒØ¯ Ø¯Ø§Ø®Ù„ÛŒ'}</span>
      </div>
    </div>
  </div>
</body>
</html>`
}
