import { describe, it, expect } from 'vitest'
import { buildInternalReceiptHtml } from '../../server/templates/receipt.html.js'

describe('internal receipt shared HTML template', () => {
  it('renders all required Persian fields, escapes HTML, and has zero external URLs', () => {
    const html = buildInternalReceiptHtml({
      buildingName: 'برج <تست>',
      buildingAddress: 'تهران، خیابان ولیعصر',
      buildingPhone: '02188889999',
      receiptNumber: 'R-1405-0001',
      issuedAt: new Date(Date.UTC(2026, 2, 21)),
      payerName: 'علی رضایی',
      receiverName: 'مدیر ساختمان',
      amountRial: 25000000n,
      amountInWords: 'دو میلیون و پانصد هزار تومان',
      subject: 'شارژ فروردین ۱۴۰۵',
      unitNumber: '301',
      paymentMethod: 'BANK_TRANSFER',
      trackingNumber: 'TRK-998877',
      description: 'واریز از طریق همراه بانک',
      displayCurrency: 'TOMAN',
      stampDataUri: 'data:image/png;base64,AAAA',
      signatureDataUri: 'data:image/png;base64,BBBB'
    })

    expect(html).toContain('id="receipt-root"')
    expect(html).toContain('برج &lt;تست&gt;')
    expect(html).not.toContain('برج <تست>')
    expect(html).toContain('R-1405-0001'.replace(/\d/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]))
    expect(html).toContain('دو میلیون و پانصد هزار تومان')
    expect(html).toContain('۲,۵۰۰,۰۰۰ تومان')
    expect(html).toContain('۲۵,۰۰۰,۰۰۰ ریال')
    expect(html).toContain('data:image/png;base64,AAAA')
    expect(html).toContain('data:image/png;base64,BBBB')
    expect(html).not.toMatch(/https?:\/\//i)
  })
})
