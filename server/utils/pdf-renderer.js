import { chromium } from 'playwright-core'
import fs from 'node:fs'
import { AppError } from './errors.js'

const WINDOWS_BROWSER_CANDIDATES = [
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe'
]

function detectWindowsBrowserExecutable() {
  for (const p of WINDOWS_BROWSER_CANDIDATES) {
    if (fs.existsSync(p)) return p
  }
  return null
}

async function launchBrowser() {
  const config = useRuntimeConfig()
  const explicitExec = (config.pdfBrowserExecutable || '').trim()
  const channel = (config.pdfBrowserChannel || 'msedge').trim()

  const baseArgs = ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']

  if (explicitExec && fs.existsSync(explicitExec)) {
    return chromium.launch({ executablePath: explicitExec, headless: true, args: baseArgs })
  }

  if (channel === 'msedge' || channel === 'chrome') {
    try {
      return await chromium.launch({ channel, headless: true, args: baseArgs })
    } catch {
      // ادامه به جست‌وجوی فایل اجرایی محلی
    }
  }

  const detected = detectWindowsBrowserExecutable()
  if (detected) {
    return chromium.launch({ executablePath: detected, headless: true, args: baseArgs })
  }

  try {
    return await chromium.launch({ headless: true, args: baseArgs })
  } catch (err) {
    throw new AppError(
      'PDF_BROWSER_UNAVAILABLE',
      'مرورگر سازگار برای تولید PNG/PDF یافت نشد. Microsoft Edge یا مسیر PDF_BROWSER_EXECUTABLE را بررسی کنید.',
      500,
      { detail: err?.message }
    )
  }
}

/**
 * رندر یک قالب HTML مشترک به صورت هم‌زمان به PDF و/یا PNG
 * محتوای هر دو خروجی از یک DOM واحد ساخته می‌شود تا هیچ اختلافی نداشته باشند.
 */
export async function renderHtmlDocument(html, options = {}) {
  const {
    pdf = true,
    png = false,
    pngSelector = '#receipt-root',
    pdfFormat = 'A5',
    landscape = true,
    margin = { top: '8mm', right: '8mm', bottom: '8mm', left: '8mm' },
    viewport = { width: 1000, height: 700 }
  } = options

  let browser
  try {
    browser = await launchBrowser()
    const context = await browser.newContext({
      viewport,
      deviceScaleFactor: 2
    })
    const page = await context.newPage()

    // مسدودسازی هرگونه درخواست اینترنتی ناخواسته در زمان رندر رسید
    await page.route('**/*', (route) => {
      const url = route.request().url()
      if (url.startsWith('data:') || url.startsWith('about:') || url.startsWith('blob:')) {
        return route.continue()
      }
      return route.abort()
    })

    await page.setContent(html, { waitUntil: 'load' })
    await page.evaluate(async () => {
      if (document.fonts?.ready) await document.fonts.ready
    })

    const result = {}
    if (pdf) {
      result.pdfBuffer = await page.pdf({
        format: pdfFormat,
        landscape,
        printBackground: true,
        preferCSSPageSize: true,
        pageRanges: '1',
        margin
      })
    }

    if (png) {
      const locator = page.locator(pngSelector)
      const count = await locator.count()
      result.pngBuffer = count > 0
        ? await locator.first().screenshot({ type: 'png' })
        : await page.screenshot({ type: 'png', fullPage: true })
    }

    return result
  } finally {
    if (browser) await browser.close()
  }
}
