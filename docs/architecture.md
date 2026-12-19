# سند معماری سامانه مدیریت مالی ساختمان (`building-finance`)

> **الگوی معماری:** Modular Monolith یکپارچه مبتنی بر **Nuxt 4 + Nitro + PostgreSQL + Prisma ORM**
> **زبان پیاده‌سازی:** JavaScript خالص (بدون TypeScript)

---

## ۱. نمای کلی معماری (High-Level Architecture)

پروژه به صورت یک اپلیکیشن یکپارچه (Single Repository / Full-Stack Monolith) طراحی می‌شود تا استقرار محلی روی ویندوز، مدیریت تراکنش‌های مالی، پشتیبان‌گیری و نگهداری کد در حداکثر سادگی و انسجام باشد.

```mermaid
flowchart TB
    subgraph Client["لایه ارائه (Browser - Persian RTL / Vazirmatn)"]
        Pages["Nuxt Pages (app/pages)"]
        Components["Vue Components (app/components)"]
        Composables["Composables & UI State (app/composables)"]
    end

    subgraph Server["لایه سرور (Nitro / Node.js - localhost:127.0.0.1)"]
        Middleware["Security Middleware (Host/Origin/Error)"]
        API["REST API Routes (server/api)"]
        Validators["Zod Validators (server/validators)"]
        Services["Service Layer - Business Logic (server/services)"]
        Repos["Repository Layer - Data Access (server/repositories)"]
        Templates["Shared Receipt/Report HTML Template"]
    end

    subgraph Engines["ابزارهای محلی سرور"]
        Playwright["Playwright / Local Edge (PNG & PDF)"]
        ExcelJS["ExcelJS (Import & Export)"]
        Crypto["Node Crypto (SHA-256)"]
        PgTools["pg_dump / pg_restore (Backup)"]
    end

    subgraph Persistence["لایه ذخیره‌سازی محلی"]
        PG[("PostgreSQL (BigInt Rial / UTC Dates)")]
        Storage["Local Storage (receipts / documents / imports / backups)"]
    end

    Pages --> Components
    Components --> Composables
    Composables -- "HTTP JSON / Multipart" --> Middleware
    Middleware --> API
    API --> Validators
    API --> Services
    Services --> Repos
    Repos --> PG
    Services --> Templates
    Templates --> Playwright
    Playwright --> Storage
    Services --> ExcelJS
    Services --> Crypto
    Services --> Storage
    Services --> PgTools
    PgTools --> PG
    PgTools --> Storage
```

---

## ۲. مرزبندی مسئولیت‌ها (Separation of Concerns)

قواعد سختگیرانه زیر در تمام ماژول‌ها اعمال می‌شود:

1. **Vue Pages & Components (`app/`)**
   - فقط مسئول نمایش داده، فرم، جدول، فیلتر، و تعامل کاربر.
   - **ممنوع:** نوشتن فرمول محاسبه بدهی، موجودی، تخصیص پرداخت یا تغییر وضعیت حسابداری در کامپوننت.
   - تمام اعداد مالی از API دریافت شده و تنها با توابع فرمت‌دهی `shared/utils/money.js` نمایش داده می‌شوند.
2. **REST API Handlers (`server/api/`)**
   - لایه نازک (Thin Controller): استخراج ورودی، فراخوانی Validator، فراخوانی Service، سریال‌سازی خروجی (`BigInt` → `string`) و بازگرداندن کد وضعیت استاندارد HTTP.
   - **ممنوع:** فراخوانی مستقیم `prisma` در فایل‌های `server/api/`.
3. **Validators (`server/validators/`)**
   - اعتبارسنجی تمام ورودی‌ها (body, query, params) با **Zod** پیش از ورود به Service.
   - تبدیل ایمن رشته‌های عددی مبالغ به `BigInt` و بررسی مثبت/صحیح بودن آن‌ها.
   - تبدیل و اعتبارسنجی تاریخ‌های ورودی (میلادی ISO یا شمسی در مرز API).
4. **Services (`server/services/`)**
   - قلب منطق تجاری و قوانین حسابداری:
     - کنترل دوره مالی باز (`OPEN`) پیش از ثبت تراکنش.
     - اجرای عملیات مالی مرکب درون `prisma.$transaction`.
     - بررسی انطباق تخصیص پرداخت (`PaymentAllocation`) با مبلغ پرداخت و بدهی.
     - محاسبه موجودی حساب‌ها، تراز، گزارش بدهکاران/بستانکاران و چک‌لیست بستن ماه.
     - مدیریت آپلود فایل، محاسبه SHA-256، بررسی تکراری و ذخیره ایمن.
     - تولید PNG و PDF رسید از یک قالب HTML واحد.
     - ثبت `AuditLog` برای عملیات حساس.
5. **Repositories (`server/repositories/`)**
   - تنها لایه‌ای که مستقیماً با **Prisma Client** صحبت می‌کند.
   - کپسوله‌سازی کوئری‌ها، فیلترهای `deletedAt: null`، پیجینیشن و تراکنش‌های پاس‌داده‌شده (`tx = prisma`).
   - پشتیبانی از الگوی پاس دادن تراکنش: هر متد Repository یک پارامتر اختیاری `client = prisma` می‌پذیرد تا Service بتواند چند Repository را در یک `prisma.$transaction` واحد هماهنگ کند.
6. **Shared (`shared/`)**
   - ثابت‌ها (`enums`, نام‌های فارسی وضعیت‌ها، کدهای خطا) و توابع خالص بدون وابستگی به Node/DOM (فرمت‌بندی پول، تبدیل عدد به حروف فارسی، ابزار تاریخ شمسی).

---

## ۳. ساختار دقیق پوشه‌ها

```text
building-finance/
├── app/
│   ├── assets/
│   │   ├── css/main.css              # Tailwind CSS + RTL + توکن‌های رنگی رسمی
│   │   └── fonts/                    # فایل‌های محلی Vazirmatn (.woff2)
│   ├── components/
│   │   ├── dashboard/                # کارت‌های KPI، نمودار خلاصه، آخرین تراکنش‌ها
│   │   ├── units/                    # فرم واحد، مدیریت مالک/ساکن (UnitParty)
│   │   ├── persons/                  # فرم و جزئیات اشخاص
│   │   ├── payments/                 # فرم ثبت پرداخت، تخصیص به بدهی‌ها
│   │   ├── charges/                  # شارژ تکی/گروهی، بدهی/بستانکاری اولیه
│   │   ├── expenses/                 # فرم هزینه، دکمه تولید رسید داخلی
│   │   ├── incomes/                  # فرم سایر درآمدها
│   │   ├── receipts/                 # پیش‌نمایش رسید داخلی/خارجی، آپلودر
│   │   ├── accounts/                 # کارت حساب، انتقال بین حساب‌ها
│   │   ├── transactions/             # جدول دفتر کل، فرم ابطال و اصلاح
│   │   ├── reports/                  # فیلترهای مشترک گزارش، پیش‌نمایش و دکمه خروجی
│   │   ├── maintenance/              # فرم و لیست تعمیرات
│   │   ├── imports/                  # ویزارد ورود Excel (آپلود، پیش‌نمایش، تأیید)
│   │   └── shared/                   # MoneyDisplay، JalaliDatePicker، ConfirmModal، DataTable، EmptyState، FilePreviewModal
│   ├── composables/                  # useApi، useMoneyFormat، useJalaliDate، useBuildingState
│   ├── layouts/
│   │   └── default.vue               # Sidebar راست (RTL) + Header بالا + محتوای اصلی
│   ├── pages/
│   │   ├── index.vue                 # داشبورد
│   │   ├── units/                    # لیست و جزئیات [id]
│   │   ├── persons/                  # لیست و جزئیات [id]
│   │   ├── payments/                 # لیست و ثبت پرداخت
│   │   ├── charges/                  # شارژ ماهانه، بدهی/بستانکاری، بدهکاران/بستانکاران
│   │   ├── expenses/                 # هزینه‌ها
│   │   ├── incomes/                  # سایر درآمدها (همراه نمایش تفکیکی شارژ)
│   │   ├── receipts/                 # بایگانی رسیدها و اسناد
│   │   ├── accounts/                 # حساب‌های بانکی و صندوق + انتقال
│   │   ├── transactions/             # گردش مالی (دفتر کل)
│   │   ├── reports/                  # گزارش‌ها + بستن ماه (reports/closing)
│   │   ├── maintenance/              # تعمیرات و امور ساختمان
│   │   ├── imports/                  # ورود اطلاعات Excel
│   │   ├── backups/                  # پشتیبان‌گیری و بازیابی
│   │   └── settings/                 # تنظیمات ساختمان، دسته‌بندی‌ها و نمایش پول
│   └── app.vue
│
├── server/
│   ├── api/                          # مسیرهای RESTful بر اساس ماژول (units, payments, ...)
│   │   ├── health.get.js             # وضعیت سرور و اتصال PostgreSQL
│   │   ├── building/
│   │   ├── units/
│   │   ├── persons/
│   │   ├── accounts/
│   │   ├── categories/
│   │   ├── periods/
│   │   ├── charges/
│   │   ├── payments/
│   │   ├── expenses/
│   │   ├── incomes/
│   │   ├── transactions/
│   │   ├── receipts/
│   │   ├── documents/
│   │   ├── reports/
│   │   ├── maintenance/
│   │   ├── imports/
│   │   ├── backups/
│   │   ├── audit-logs/
│   │   └── settings/
│   ├── middleware/
│   │   └── 01.local-security.js      # محدودسازی Host/Origin و هدرهای امنیتی
│   ├── plugins/
│   │   ├── 01.prisma.js              # مقداردهی اولیه/خاموشی ایمن Prisma Client
│   │   └── 02.backup-scheduler.js    # زمان‌بند اختیاری بکاپ محلی
│   ├── repositories/                 # لایه دسترسی به PostgreSQL (Prisma)
│   ├── services/                     # منطق تجاری، محاسبات مالی، PDF/PNG، Excel، Backup
│   ├── templates/
│   │   ├── receipt.html.js           # قالب مشترک HTML/CSS برای رسید PNG و PDF
│   │   └── report.html.js            # قالب مشترک HTML/CSS برای گزارش‌های PDF
│   ├── utils/
│   │   ├── prisma.js                 # نمونه singleton از PrismaClient
│   │   ├── money.js                  # تبدیل و سریال‌سازی BigInt بدون خطا
│   │   ├── errors.js                 # کلاس AppError و نگاشت خطاهای Prisma به پیام فارسی
│   │   ├── storage.js                # مدیریت امن مسیرهای storage و بررسی magic bytes
│   │   ├── pdf-renderer.js           # رندر HTML → PNG / PDF با Playwright/Edge
│   │   └── sequence.js               # تولید شماره سند یکتا و اتمیک
│   └── validators/                   # اسکیماهای Zod برای تمام endpointها
│
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.js                       # داده‌های پایه idempotent (بدون حذف اطلاعات قبلی)
│
├── shared/
│   ├── constants/                    # enums، وضعیت‌ها، برچسب‌های فارسی، دسته‌بندی‌های پیش‌فرض
│   └── utils/                        # formatMoney، amountToPersianWords، jalaliDate
│
├── storage/                          # خارج از public/ (Git ignored)
│   ├── receipts/                     # خروجی‌های PNG و PDF رسیدهای داخلی
│   ├── documents/                    # فایل‌های آپلودی خارجی (JPG/PNG/PDF)
│   ├── imports/                      # فایل‌های Excel موقت/بایگانی‌شده import
│   └── backups/                      # بسته‌های پشتیبان (zip/tar.gz)
│
├── scripts/                          # اسکریپت‌های کمکی ویندوز (start.bat, backup.ps1)
├── tests/
│   ├── unit/                         # تست محاسبات مالی، پول به حروف، تاریخ شمسی
│   └── integration/                  # تست سناریوهای ۱ تا ۱۶ روی دیتابیس واقعی تستی
├── docs/                             # مستندات طراحی فاز ۱ و راهنماها
├── .env.example
├── nuxt.config.js
├── jsconfig.json
├── package.json
└── README.md
```

*(توضیح بهبود نسبت به ساختار پیشنهادی: پوشه `shared/types/` چون پروژه بدون TypeScript است با `shared/utils/` جایگزین شد؛ پوشه `app/pages/imports/` برای ماژول ورود اطلاعات Excel اضافه شد تا در Sidebar لینک مستقیم داشته باشد؛ پوشه `server/templates/` برای قالب‌های مشترک HTML رسید و گزارش و `tests/` و `scripts/` برای اجرا روی ویندوز اضافه شدند.)*

---

## ۴. تصمیمات فنی کلیدی (Architecture Decision Records - Summary)

| تصمیم | انتخاب | دلیل و جایگزین ردشده |
| :--- | :--- | :--- |
| **نگهداری مبالغ** | `BigInt` در PostgreSQL به واحد **ریال** + انتقال به شکل `string` در JSON | جلوگیری کامل از خطای گرد کردن `Float` و سرریز `Number.MAX_SAFE_INTEGER`. |
| **دفتر مالی واحد** | جدول مرکزی `Transaction` با `direction` (`IN`/`OUT`/`NEUTRAL`) و `sourceType` | جلوگیری از ثبت دوباره پرداخت واحدها در درآمدها و تجمیع دقیق موجودی و گزارش‌ها. |
| **مدیریت ابطال/اصلاح** | دوره باز: `VOIDED` + آزادسازی تخصیص‌ها؛ دوره بسته: `ADJUSTMENT` در دوره باز جدید | جلوگیری از خطای رایج «برگشت دوبل» (هم Void و هم Counter-entry هم‌زمان) و حفظ تغییرناپذیری دوره بسته‌شده. |
| **تولید PNG و PDF رسید** | **یک قالب HTML مشترک** + رندر با Playwright (Chromium یا MS Edge نصب‌شده) | تضمین یکسانی ۱۰۰٪ محتوای PNG و PDF، پشتیبانی کامل از RTL، اتصال حروف فارسی و فونت Vazirmatn. (`pdfkit`/`jsPDF` به دلیل ضعف جدی در shaping فارسی رد شدند.) |
| **گزارش‌های PDF** | استفاده مجدد از موتور Playwright | صفر وابستگی اضافه، خروجی فارسی کاملاً تمیز و قابل چاپ. |
| **ورود و خروج Excel** | `exceljs` | پشتیبانی بومی از `rightToLeft` در شیت، قالب‌بندی سلول‌ها و خواندن/نوشتن امن `.xlsx`. |
| **تقویم شمسی** | `jalaali-js` + لایه فرمت‌دهی مشترک در `shared/utils/jalali.js` | بسیار سبک، بدون وابستگی، کاملاً آفلاین و دقیق در تبدیل رفت‌وبرگشت میلادی/شمسی. |
| **تشخیص فایل تکراری** | SHA-256 روی بایت‌های اصلی فایل ذخیره شده در `Document` | جلوگیری از بایگانی تکراری، پاسخ `409` همراه لینک به فایل موجود و حفظ فایل اصلی. |
| **اعتبارسنجی آپلود** | بررسی پسوند + MIME + **Magic Bytes** (امضای باینری فایل) | جلوگیری از آپلود فایل مخرب با تغییر نام پسوند. |
| **نسخه Prisma** | Prisma 6.x (`prisma-client-js`) | پایداری بالا با JavaScript خالص، ESM/Nitro و محیط‌های آفلاین. |
| **فونت و آیکون آفلاین** | فایل‌های محلی `.woff2` فونت Vazirmatn + پکیج محلی آیکون Lucide | عدم نیاز به اتصال اینترنت در هنگام اجرا و تولید PDF/PNG. |
| **پشتیبان‌گیری** | آرشیو قابل حمل شامل `pg_dump` (custom format) + کپی `storage/` + `manifest.json` با SHA-256 | تضمین بازیابی کامل و یکپارچه دیتابیس و اسناد، قابل اعتبارسنجی پیش از Restore. |

---

## ۵. جریان‌های حساس و قواعد اجرایی (Critical Flows)

### ۵.۱. جریان ثبت پرداخت واحد و تخصیص به بدهی
```mermaid
sequenceDiagram
    participant UI as فرم ثبت پرداخت
    participant API as POST /api/payments
    participant Svc as PaymentService
    participant DB as PostgreSQL ($transaction)

    UI->>API: واحد، شخص، مبلغ (ریال)، حساب، روش، دوره، تخصیص‌ها
    API->>Svc: اعتبارسنجی Zod و تبدیل مبلغ به BigInt
    Svc->>DB: شروع Prisma $transaction
    Svc->>DB: بررسی باز بودن FiscalPeriod
    Svc->>DB: تولید شماره تراکنش یکتا (DocumentSequence)
    Svc->>DB: ایجاد Transaction (INCOME / UNIT_PAYMENT / POSTED)
    opt تخصیص به بدهی‌ها (دستی یا FIFO)
        Svc->>DB: قفل و خواندن UnitChargeهای فعال واحد
        Svc->>DB: بررسی عدم تجاوز جمع تخصیص از مبلغ پرداخت و مانده هر بدهی
        Svc->>DB: درج PaymentAllocationها
    end
    Svc->>DB: درج AuditLog
    DB-->>Svc: Commit
    Svc-->>API: پرداخت + وضعیت تخصیص / بستانکاری مازاد
    API-->>UI: 201 Created (BigInt به صورت string)
```

### ۵.۲. جریان تولید رسید داخلی (PNG و PDF)
1. کاربر از صفحه پرداخت، هزینه یا رسیدها روی «صدور رسید داخلی» کلیک می‌کند.
2. `ReceiptService`:
   - اطلاعات تراکنش/هزینه/واحد/ساختمان را می‌خواند (هیچ `Transaction` جدیدی نمی‌سازد!).
   - مبلغ به حروف را در سرور تولید و روی رکورد `Receipt` فریز می‌کند.
   - قالب مشترک `server/templates/receipt.html.js` را با داده پر می‌کند (HTML escaping کامل برای جلوگیری از XSS).
   - با Playwright یک صفحه را لود می‌کند، فونت محلی Vazirmatn را تضمین می‌کند:
     - از همان صفحه **PDF** (`page.pdf`) تولید و ذخیره می‌کند.
     - از همان صفحه **PNG** با کیفیت بالا (`locator.screenshot` / `deviceScaleFactor: 2`) تولید و ذخیره می‌کند.
   - متادیتا و SHA-256 هر فایل در `Document` و ارتباط با تراکنش در `TransactionDocument` ثبت می‌شود.

### ۵.۳. جریان امنیتی فایل‌های محلی
- هر فایل در `storage/<category>/<YYYY>/<MM>/<uuid>.<ext>` ذخیره می‌شود.
- دسترسی مستقیم از وب غیرممکن است.
- دانلود و پیش‌نمایش از طریق `/api/documents/[id]/file?mode=inline|attachment`:
  - بازیابی مسیر نسبی از PostgreSQL.
  - نرمال‌سازی با `path.resolve` و کنترل شروع شدن با `STORAGE_ROOT` (ممانعت قطعی از Path Traversal).
  - ارسال هدر `X-Content-Type-Options: nosniff` و `Content-Type` معتبر ذخیره‌شده در DB.

### ۵.۴. محدودیت‌های امنیتی Localhost
- `HOST=127.0.0.1` به صورت پیش‌فرض.
- میدلور `01.local-security.js`:
  - فقط درخواست‌های با `Host` مجاز (`127.0.0.1`, `localhost`) را می‌پذیرد (مقابله با DNS Rebinding).
  - در درخواست‌های تغییر وضعیت (`POST`, `PUT`, `PATCH`, `DELETE`) اگر `Origin` یا `Sec-Fetch-Site` از دامنه خارجی باشد، پاسخ `403 Forbidden` برمی‌گرداند (مقابله با CSRF محلی از طریق تب‌های دیگر مرورگر).
  - عدم ثبت مقادیر حساس (شماره کارت کامل، رمز دیتابیس و…) در لاگ‌ها و پاسخ‌های خطا.

---

## ۶. قراردادهای استاندارد API

- **پیشوند:** `/api/...`
- **ساختار پاسخ موفق:**
  ```json
  {
    "success": true,
    "data": { ... },
    "meta": { "page": 1, "pageSize": 20, "total": 140 }
  }
  ```
- **ساختار پاسخ خطا:**
  ```json
  {
    "success": false,
    "error": {
      "code": "PERIOD_CLOSED",
      "message": "این دوره مالی بسته شده است و امکان ثبت مستقیم تراکنش در آن وجود ندارد.",
      "details": null
    }
  }
  ```
- **کدهای وضعیت:** `200`, `201`, `400` (Validation), `404`, `409` (Duplicate / Conflict / Closed Period), `422` (Business rule violation), `500`.
- **نمایش پول:** تمامی فیلدهای پولی با پسوند `Rial` در صورت نیاز یا به عنوان مقدار عدد صحیح `string` بازگردانده می‌شوند (مثلاً `"amount": "25000000"`).

---

## ۷. استراتژی تست و کنترل کیفیت

- **تست‌های واحد (`tests/unit/`):**
  - `money.js` (فرمت ریال/تومان، جمع/تفریق `BigInt`، تبدیل عدد به حروف فارسی در محدوده‌های مرزی ۰ تا میلیاردها).
  - `jalali.js` (تبدیل دقیق تاریخ میلادی/شمسی، سال کبیسه، اولین و آخرین روز ماه).
  - اعتبارسنج‌های Zod.
- **تست‌های یکپارچگی مالی (`tests/integration/`):**
  - روی یک دیتابیس جداگانه PostgreSQL (`DATABASE_URL_TEST`) با پاک‌سازی کنترل‌شده قبل/بعد از تست.
  - پوشش کامل ۱۶ سناریوی الزامی بخش ۲۰ نیازمندی‌ها (پرداخت تکی، ناقص، چندماهه، مازاد، هزینه با/بدون رسید، رسید داخلی و خارجی، جلوگیری از تکرار فایل SHA-256، انتقال بین حساب‌ها، محاسبه موجودی، بدهی واحد، ابطال، اصلاح، بستن ماه، Backup & Restore).
