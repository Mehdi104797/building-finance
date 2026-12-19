import { formatJalali } from '#shared/utils/jalali.js'

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Ù‚Ø§Ù„Ø¨ Ù…Ø´ØªØ±Ú© HTML Ø¨Ø±Ø§ÛŒ ØªÙˆÙ„ÛŒØ¯ Ú¯Ø²Ø§Ø±Ø´â€ŒÙ‡Ø§ÛŒ PDF ÙØ§Ø±Ø³ÛŒ Ø±Ø§Ø³Øªâ€ŒØ¨Ù‡â€ŒÚ†Ù¾
 */
export function buildReportHtml({
  buildingName,
  title,
  subtitle = '',
  generatedAt = new Date(),
  summaryCards = [],
  columns = [],
  rows = [],
  fontCss = ''
}) {
  return `<!DOCTYPE html>
<html lang="fa" dir="rtl">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    ${fontCss}
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      font-family: "Vazirmatn", Tahoma, Arial, sans-serif;
      direction: rtl;
      color: #0f172a;
      background: #fff;
      font-size: 11px;
      line-height: 1.6;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .header {
      border-bottom: 2px solid #0f766e;
      padding-bottom: 10px;
      margin-bottom: 14px;
      display: flex;
      justify-content: space-between;
      align-items: flex-end;
    }
    .header h1 { font-size: 16px; color: #0f766e; }
    .header p { font-size: 11px; color: #475569; }
    .summary {
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 8px;
      margin-bottom: 14px;
    }
    .card {
      border: 1px solid #cbd5e1;
      border-radius: 6px;
      padding: 8px 10px;
      background: #f8fafc;
    }
    .card .label { font-size: 10px; color: #64748b; }
    .card .value { font-size: 12px; font-weight: 700; color: #0f172a; margin-top: 2px; }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    th, td {
      border: 1px solid #cbd5e1;
      padding: 6px 8px;
      text-align: right;
    }
    th {
      background: #eef7f6;
      color: #0b4f4a;
      font-weight: 700;
    }
    tbody tr:nth-child(even) { background: #f8fafc; }
    .footer {
      margin-top: 16px;
      font-size: 10px;
      color: #64748b;
      text-align: center;
    }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>${escapeHtml(title)}</h1>
      <p>${escapeHtml(buildingName)}${subtitle ? ' â€” ' + escapeHtml(subtitle) : ''}</p>
    </div>
    <div>
      <p>ØªØ§Ø±ÛŒØ® ØªÙ‡ÛŒÙ‡: ${escapeHtml(formatJalali(generatedAt, { longMonth: true }))}</p>
    </div>
  </div>

  ${summaryCards.length > 0
    ? `<div class="summary">${summaryCards.map((c) => `<div class="card"><div class="label">${escapeHtml(c.label)}</div><div class="value">${escapeHtml(c.value)}</div></div>`).join('')}</div>`
    : ''}

  <table>
    <thead>
      <tr>${columns.map((c) => `<th>${escapeHtml(c.header)}</th>`).join('')}</tr>
    </thead>
    <tbody>
      ${rows.length > 0
        ? rows.map((r) => `<tr>${columns.map((c) => `<td>${escapeHtml(r[c.key] ?? 'â€”')}</td>`).join('')}</tr>`).join('')
        : `<tr><td colspan="${columns.length}" style="text-align:center;color:#64748b;">Ù…ÙˆØ±Ø¯ÛŒ ÛŒØ§ÙØª Ù†Ø´Ø¯</td></tr>`}
    </tbody>
  </table>

  <div class="footer">Ú¯Ø²Ø§Ø±Ø´ Ø±Ø³Ù…ÛŒ ØªÙˆÙ„ÛŒØ¯Ø´Ø¯Ù‡ ØªÙˆØ³Ø· Ø³Ø§Ù…Ø§Ù†Ù‡ Ù…Ø¯ÛŒØ±ÛŒØª Ù…Ø§Ù„ÛŒ Ø³Ø§Ø®ØªÙ…Ø§Ù†</div>
</body>
</html>`
}
