# طراحی دیتابیس سامانه مدیریت مالی ساختمان (`PostgreSQL` + `Prisma ORM`)

> **اصول بنیادین مدل داده:**
> 1. **کلید اصلی:** `UUID` برای تمام جداول.
> 2. **مبالغ مالی:** منحصراً `BIGINT` در PostgreSQL به واحد **ریال** (بدون استفاده از `Float` یا `Decimal` تقریبی). تمام مبالغ عملیاتی مثبت (`> 0`) هستند و جهت مالی توسط `direction` مشخص می‌شود.
> 3. **تاریخ‌ها:** ذخیره استاندارد میلادی (`TIMESTAMPTZ` برای لحظه وقوع/ثبت و `DATE` برای تاریخ‌های تقویمی بدون زمان مانند سررسید و مرز دوره). هیچ تاریخ شمسی به عنوان ستون اصلی تاریخ ذخیره نمی‌شود.
> 4. **ارتباط‌های واقعی:** هیچ رابطه بین تراکنش، سند، رسید و واحد به صورت JSON ذخیره نمی‌شود؛ همه با Foreign Key واقعی و جدول‌های واسط پیاده‌سازی می‌شوند.
> 5. **محافظت از تاریخچه:** `Soft Delete` (`deletedAt`) روی موجودیت‌های پایه؛ ممنوعیت حذف فیزیکی تراکنش‌های مالی و اسناد مرتبط.
> 6. **Auditability:** تمام جداول دارای `createdAt` و `updatedAt` هستند.

---

## ۱. نمودار روابط موجودیت‌ها (ER Diagram)

```mermaid
erDiagram
    Building ||--o{ Unit : "contains"
    Building ||--o{ FiscalPeriod : "has"
    Building ||--o{ FinancialAccount : "owns"
    Building ||--o{ FinancialCategory : "defines"
    Building ||--o{ Transaction : "records"
    Building ||--o{ Receipt : "issues"
    Building ||--o{ MaintenanceTask : "tracks"
    Building ||--o{ AppSetting : "configures"

    Unit ||--o{ UnitParty : "has history"
    Person ||--o{ UnitParty : "linked to"
    Unit ||--o{ UnitCharge : "owes"
    Unit ||--o{ Transaction : "related to"
    Unit ||--o{ Receipt : "referenced on"

    Person ||--o{ Transaction : "pays/receives"
    FiscalPeriod ||--o{ UnitCharge : "scopes"
    FiscalPeriod ||--o{ Transaction : "scopes"

    FinancialAccount ||--o{ Transaction : "source/dest"
    FinancialAccount ||--o{ TransactionTransfer : "fromAccount"
    FinancialAccount ||--o{ TransactionTransfer : "toAccount"

    FinancialCategory ||--o{ Transaction : "classifies"

    Transaction ||--o| TransactionTransfer : "has transfer legs"
    Transaction ||--o{ PaymentAllocation : "allocates"
    UnitCharge ||--o{ PaymentAllocation : "settled by"

    Transaction ||--o{ Receipt : "evidenced by"
    Transaction ||--o{ TransactionDocument : "attaches"
    Document ||--o{ TransactionDocument : "attached to"
    Document ||--o{ Receipt : "stores file"
    Document ||--o{ MaintenanceDocument : "attached to"
    MaintenanceTask ||--o{ MaintenanceDocument : "has files"
    MaintenanceTask ||--o{ Transaction : "costs"
    Unit ||--o{ MaintenanceTask : "optional unit"

    Transaction ||--o| Transaction : "corrects/reverses"
    Receipt ||--o| Receipt : "reissues"
```

---

## ۲. شمارشگرهای وضعیت (Enums)

| Enum | مقادیر | کاربرد |
| :--- | :--- | :--- |
| `UnitStatus` | `ACTIVE`, `VACANT`, `INACTIVE` | وضعیت واحد |
| `UnitPartyRole` | `OWNER`, `RESIDENT`, `TENANT`, `REPRESENTATIVE` | نوع ارتباط شخص با واحد |
| `ResponsiblePartyType` | `OWNER`, `RESIDENT` | تفکیک بدهی و پرداخت مالک از ساکن |
| `FiscalPeriodStatus` | `OPEN`, `CLOSED` | وضعیت دوره مالی ماهانه |
| `AccountType` | `CASH`, `BANK`, `OTHER` | نوع صندوق یا حساب بانکی |
| `CategoryType` | `INCOME`, `EXPENSE` | نوع دسته‌بندی مالی |
| `TransactionType` | `INCOME`, `EXPENSE`, `TRANSFER`, `ADJUSTMENT` | نوع عملیات در دفتر کل |
| `TransactionDirection` | `IN`, `OUT`, `NEUTRAL` | جهت گردش روی موجودی حساب |
| `TransactionSourceType` | `UNIT_PAYMENT`, `MISC_INCOME`, `BUILDING_EXPENSE`, `INTERNAL_TRANSFER`, `OPENING_CREDIT`, `MANUAL_ADJUSTMENT` | منشأ دقیق برای تفکیک شارژ از سایر درآمدها و عدم احتساب دوبل |
| `TransactionStatus` | `DRAFT`, `UNPAID`, `POSTED`, `VOIDED` | چرخه عمر تراکنش |
| `PaymentMethod` | `CASH`, `CARD_TO_CARD`, `BANK_TRANSFER`, `OTHER` | روش پرداخت |
| `ChargeType` | `MONTHLY_CHARGE`, `OPENING_DEBT`, `SPECIAL_ASSESSMENT`, `PENALTY`, `OTHER` | نوع مطالبه واحد |
| `ChargeStatus` | `ACTIVE`, `CANCELLED` | وضعیت شارژ/بدهی |
| `AllocationStatus` | `ACTIVE`, `VOIDED` | وضعیت تخصیص پرداخت |
| `ReceiptType` | `INTERNAL`, `EXTERNAL` | تمایز کامل رسید داخلی و خارجی |
| `DocumentRole` | `RECEIPT`, `GENERATED_PDF`, `GENERATED_PNG`, `INVOICE`, `CONTRACT`, `OTHER` | نقش فایل پیوست‌شده به تراکنش |
| `MaintenanceStatus` | `NEW`, `REVIEWING`, `IN_PROGRESS`, `COMPLETED`, `CANCELLED` | وضعیت امور تعمیرات |
| `BackupStatus` | `RUNNING`, `SUCCESS`, `FAILED`, `RESTORED` | وضعیت پشتیبان‌گیری |
| `ImportType` | `UNITS`, `PERSONS`, `CHARGES`, `PAYMENTS`, `EXPENSES`, `INCOMES` | نوع ورود Excel |
| `ImportStatus` | `PREVIEW`, `COMPLETED`, `PARTIAL`, `FAILED`, `CANCELLED` | وضعیت دسته ورود اطلاعات |

---

## ۳. شرح کامل مدل‌های دیتابیس (۱۹ مدل اصلی + ۲ مدل کمکی پیشنهادی)

### ۳.۱. گروه ساختمان، واحدها و اشخاص

1. **`Building`** (`buildings`)
   - `id` (UUID, PK)
   - `name` (String, Required) — عنوان ساختمان
   - `address` (String?)
   - `floorsCount` (Int, default 1)
   - `unitsCount` (Int, default 0)
   - `managerName` (String?)
   - `managerPhone` (String?)
   - `contactEmail` (String?)
   - `description` (String?)
   - `stampDocumentId` (UUID?, FK → `Document`) — تصویر مهر ساختمان برای رسید داخلی
   - `signatureDocumentId` (UUID?, FK → `Document`) — تصویر امضای مدیر برای رسید داخلی
   - `isActive` (Boolean, default true)
   - `createdAt`, `updatedAt`, `deletedAt`

2. **`Unit`** (`units`)
   - `id` (UUID, PK)
   - `buildingId` (UUID, FK → `Building`)
   - `unitNumber` (String, Required) — مثلاً `"1"`, `"201"`
   - `floor` (Int, Required)
   - `areaSqm` (Decimal(8,2)?) — متراژ (متر مربع، داده غیرمالی)
   - `parkingCount` (Int, default 0)
   - `storageCount` (Int, default 0)
   - `status` (`UnitStatus`, default `ACTIVE`)
   - `description` (String?)
   - `isActive` (Boolean, default true)
   - `createdAt`, `updatedAt`, `deletedAt`
   - **Unique:** `(buildingId, unitNumber)` *(partial index در SQL برای `deletedAt IS NULL`)*
   - **Index:** `(buildingId, floor)`, `(buildingId, status)`

3. **`Person`** (`persons`)
   - `id` (UUID, PK)
   - `fullName` (String, Required)
   - `phone` (String?)
   - `secondaryPhone` (String?)
   - `description` (String?)
   - `isActive` (Boolean, default true)
   - `createdAt`, `updatedAt`, `deletedAt`
   - **Index:** `(fullName)`, `(phone)`

4. **`UnitParty`** (`unit_parties`) — تاریخچه مالکیت و سکونت
   - `id` (UUID, PK)
   - `unitId` (UUID, FK → `Unit`)
   - `personId` (UUID, FK → `Person`)
   - `role` (`UnitPartyRole`)
   - `startDate` (Date, Required)
   - `endDate` (Date?) — `NULL` به معنی ارتباط فعال فعلی
   - `isPrimary` (Boolean, default false) — شخص اصلی تماس/صورت‌حساب در آن نقش
   - `description` (String?)
   - `isActive` (Boolean, default true)
   - `createdAt`, `updatedAt`
   - **Constraint (SQL Check):** `end_date IS NULL OR end_date >= start_date`
   - **Index:** `(unitId, role, endDate)`, `(personId, isActive)`
   - *قاعده:* با تغییر مالک یا ساکن، رکورد قبلی حذف نمی‌شود؛ فقط `endDate` ثبت و `isActive` در صورت نیاز به‌روزرسانی می‌شود.

---

### ۳.۲. گروه تقویم مالی، حساب‌ها و دسته‌بندی‌ها

5. **`FiscalPeriod`** (`fiscal_periods`)
   - `id` (UUID, PK)
   - `buildingId` (UUID, FK → `Building`)
   - `year` (Int, Required) — سال شمسی (مثلاً `1405`)
   - `month` (Int, Required, Check `1..12`) — ماه شمسی
   - `title` (String, Required) — برچسب نمایشی مثل «فروردین ۱۴۰۵»
   - `startDate` (Date, Required) — معادل میلادی اول ماه شمسی
   - `endDate` (Date, Required) — معادل میلادی آخر ماه شمسی (inclusive)
   - `status` (`FiscalPeriodStatus`, default `OPEN`)
   - `closedAt` (DateTime?)
   - `closingNotes` (String?)
   - `closingSnapshot` (Json?) — اسنپ‌شات غیرقابل‌تغییر گزارش نهایی هنگام بستن ماه (فقط برای بایگانی گزارش؛ هیچ رابطه‌ای داخل JSON نیست)
   - `closingReportDocumentId` (UUID?, FK → `Document`) — PDF رسمی گزارش بسته‌شده
   - `createdAt`, `updatedAt`
   - **Unique:** `(buildingId, year, month)`
   - **Constraint (SQL Check):** `month BETWEEN 1 AND 12`, `end_date >= start_date`

6. **`FinancialAccount`** (`financial_accounts`)
   - `id` (UUID, PK)
   - `buildingId` (UUID, FK → `Building`)
   - `title` (String, Required) — مثلاً «صندوق نقدی»، «بانک ملی اصلی»
   - `type` (`AccountType`)
   - `accountNumber` (String?)
   - `cardNumberMasked` (String?) — ذخیره امن یا نمایش ماسک‌شده در لاگ‌ها
   - `bankName` (String?)
   - `openingBalance` (BigInt, default 0) — ریال (می‌تواند `>= 0` باشد)
   - `openingDate` (Date, Required)
   - `description` (String?)
   - `isActive` (Boolean, default true)
   - `createdAt`, `updatedAt`, `deletedAt`
   - **Index:** `(buildingId, type, isActive)`

7. **`FinancialCategory`** (`financial_categories`)
   - `id` (UUID, PK)
   - `buildingId` (UUID, FK → `Building`)
   - `name` (String, Required)
   - `code` (String?) — کلید پایدار برای دسته‌بندی‌های سیستمی (مثلاً `UNIT_CHARGE_INCOME`, `UTILITY_ELECTRICITY`)
   - `type` (`CategoryType`: `INCOME` | `EXPENSE`)
   - `isSystem` (Boolean, default false) — محافظت از حذف دسته‌بندی‌های پایه
   - `sortOrder` (Int, default 0)
   - `isActive` (Boolean, default true)
   - `createdAt`, `updatedAt`, `deletedAt`
   - **Unique:** `(buildingId, type, name)` و `(buildingId, code)` (در صورت غیر تهی بودن `code`)

---

### ۳.۳. گروه دفتر کل، شارژها، تخصیص‌ها و انتقال‌ها

8. **`Transaction`** (`transactions`) — دفتر مالی مرکزی
   - `id` (UUID, PK)
   - `buildingId` (UUID, FK → `Building`)
   - `transactionNumber` (String, Unique, Required) — مثال: `PAY-1405-0001`, `EXP-1405-0001`, `INC-1405-0001`, `TRF-1405-0001`, `ADJ-1405-0001`
   - `type` (`TransactionType`)
   - `sourceType` (`TransactionSourceType`)
   - `direction` (`TransactionDirection`) — برای `INCOME`: `IN`، برای `EXPENSE`: `OUT`، برای `TRANSFER`: `NEUTRAL`، برای `ADJUSTMENT`: `IN` یا `OUT`
   - `status` (`TransactionStatus`, default `DRAFT`)
   - `amount` (BigInt, Required, Check `> 0`) — واحد: ریال
   - `affectsAccountBalance` (Boolean, default true) — برای `OPENING_CREDIT` غیرنقدی مقدار `false` می‌گیرد تا موجودی بانک/صندوق را کاذب افزایش ندهد!
   - `occurredAt` (Date, Required) — تاریخ وقوع هزینه/عملیات
   - `paidAt` (Date?) — تاریخ پرداخت/دریافت واقعی (الزامی هنگام `POSTED`)
   - `fiscalPeriodId` (UUID, FK → `FiscalPeriod`)
   - `accountId` (UUID?, FK → `FinancialAccount`) — برای `EXPENSE` در حالت `UNPAID`/`DRAFT` و `OPENING_CREDIT` و `TRANSFER` می‌تواند `NULL` باشد؛ برای `INCOME`/`EXPENSE` در حالت `POSTED` الزامی است.
   - `categoryId` (UUID?, FK → `FinancialCategory`) — برای `INCOME`/`EXPENSE` الزامی
   - `unitId` (UUID?, FK → `Unit`) — برای پرداخت واحد، درآمد مرتبط با واحد یا بستانکاری اولیه
   - `personId` (UUID?, FK → `Person`) — پرداخت‌کننده یا دریافت‌کننده
   - `counterpartyName` (String?) — نام آزاد دریافت‌کننده/پرداخت‌کننده (مثلاً «اداره برق» یا «آسانسورسازی البرز»)
   - `payerRole` (`ResponsiblePartyType?`) — تفکیک پرداخت مالک از ساکن
   - `paymentMethod` (`PaymentMethod?`)
   - `trackingNumber` (String?) — شماره پیگیری بانکی
   - `title` (String, Required)
   - `description` (String?)
   - `maintenanceTaskId` (UUID?, FK → `MaintenanceTask`) — اتصال هزینه تعمیر به پرونده تعمیر
   - `correctsTransactionId` (UUID?, FK → `Transaction`) — ارجاع به تراکنش ابطال‌شده یا اصلاح‌شده
   - `importBatchId` (UUID?, FK → `ImportBatch`)
   - `postedAt` (DateTime?)
   - `voidedAt` (DateTime?)
   - `voidReason` (String?)
   - `createdAt`, `updatedAt`, `deletedAt` *(Soft Delete فقط برای `DRAFT` مجاز است!)*
   - **Constraints (SQL Check):**
     - `amount > 0`
     - `status <> 'POSTED' OR paid_at IS NOT NULL`
     - `status <> 'VOIDED' OR voided_at IS NOT NULL`
   - **Indexes:**
     - `(buildingId, fiscalPeriodId, status, type)`
     - `(accountId, status, paidAt)`
     - `(unitId, sourceType, status)`
     - `(categoryId, status, occurredAt)`
     - `(status, occurredAt)`
     - `(trackingNumber)`

9. **`TransactionTransfer`** (`transaction_transfers`) — دو سر انتقال بین حساب‌ها
   - `id` (UUID, PK)
   - `transactionId` (UUID, Unique, FK → `Transaction`) — رابطه 1:1 با تراکنش نوع `TRANSFER`
   - `fromAccountId` (UUID, FK → `FinancialAccount`)
   - `toAccountId` (UUID, FK → `FinancialAccount`)
   - `amount` (BigInt, Required, Check `> 0`) — همیشه برابر `Transaction.amount`
   - `description` (String?)
   - `createdAt`, `updatedAt`
   - **Constraint (SQL Check):** `from_account_id <> to_account_id`, `amount > 0`
   - **Index:** `(fromAccountId)`, `(toAccountId)`
   - *نکته کارمزد بانکی انتقال:* در صورت وجود کارمزد، به صورت یک تراکنش `EXPENSE` مجزا (متصل از طریق `correctsTransactionId` یا توضیح مشترک درون همان `$transaction`) ثبت می‌شود تا اصل «انتقال درآمد/هزینه نیست» خدشه‌دار نشود.

10. **`UnitCharge`** (`unit_charges`) — شارژها، بدهی قبلی و مطالبات واحد
    - `id` (UUID, PK)
    - `unitId` (UUID, FK → `Unit`)
    - `fiscalPeriodId` (UUID, FK → `FiscalPeriod`)
    - `chargeType` (`ChargeType`, default `MONTHLY_CHARGE`)
    - `responsiblePartyType` (`ResponsiblePartyType`, default `RESIDENT`) — مالک یا ساکن
    - `amount` (BigInt, Required, Check `> 0`) — ریال
    - `dueDate` (Date, Required)
    - `status` (`ChargeStatus`, default `ACTIVE`)
    - `description` (String?)
    - `importBatchId` (UUID?, FK → `ImportBatch`)
    - `createdAt`, `updatedAt`, `deletedAt`
    - **Partial Unique Index (SQL در Migration):**
      `CREATE UNIQUE INDEX uq_unit_monthly_charge ON unit_charges (unit_id, fiscal_period_id, responsible_party_type) WHERE charge_type = 'MONTHLY_CHARGE' AND status = 'ACTIVE' AND deleted_at IS NULL;`
      *(این ایندکس تضمین می‌کند برای هر واحد، در هر دوره مالی و برای هر نقش مسئول، شارژ ماهانه دقیقاً یک بار ثبت شود، در حالی که بدهی قبلی یا شارژ عمرانی فوق‌العاده مالک هم‌زمان ممکن است.)*
    - **Index:** `(unitId, status, dueDate)`, `(fiscalPeriodId, status, responsiblePartyType)`

11. **`PaymentAllocation`** (`payment_allocations`) — تخصیص پرداخت/بستانکاری به بدهی
    - `id` (UUID, PK)
    - `transactionId` (UUID, FK → `Transaction`) — تراکنش `UNIT_PAYMENT` یا `OPENING_CREDIT`
    - `unitChargeId` (UUID, FK → `UnitCharge`)
    - `allocatedAmount` (BigInt, Required, Check `> 0`) — ریال
    - `status` (`AllocationStatus`, default `ACTIVE`)
    - `allocatedAt` (DateTime, default now)
    - `voidedAt` (DateTime?)
    - `note` (String?)
    - `createdAt`, `updatedAt`
    - **Constraint (SQL Check):** `allocated_amount > 0`
    - **Index:** `(transactionId, status)`, `(unitChargeId, status)`
    - *قانون درون `$transaction`:*
      - مجموع `ACTIVE` تخصیص‌های یک `transactionId` ≤ `transaction.amount`
      - مجموع `ACTIVE` تخصیص‌های یک `unitChargeId` ≤ `unitCharge.amount`
      - `transaction.unitId === unitCharge.unitId`

---

### ۳.۴. گروه رسیدها و بایگانی اسناد

12. **`Document`** (`documents`) — فهرست تمام فایل‌های فیزیکی Storage
    - `id` (UUID, PK)
    - `originalName` (String, Required) — فقط جهت نمایش، هرگز برای مسیر دیسک استفاده نمی‌شود
    - `storedName` (String, Unique, Required) — `<uuid>.<ext>`
    - `relativePath` (String, Unique, Required) — مثلاً `documents/2026/12/<uuid>.pdf` یا `receipts/2026/12/<uuid>.png`
    - `mimeType` (String, Required) — تأییدشده با Magic Bytes
    - `extension` (String, Required)
    - `sizeBytes` (BigInt, Required, Check `> 0`)
    - `sha256` (String(64), Required) — هش برای تشخیص فایل تکراری
    - `category` (String, Required) — `RECEIPT` | `DOCUMENT` | `REPORT`
    - `title` (String?)
    - `description` (String?)
    - `documentDate` (Date?)
    - `isActive` (Boolean, default true)
    - `createdAt`, `updatedAt`, `deletedAt`
    - **Partial Unique Index (SQL در Migration):**
      `CREATE UNIQUE INDEX uq_documents_sha256_active ON documents (sha256) WHERE deleted_at IS NULL;`
    - **Index:** `(category, documentDate)`, `(sha256)`

13. **`Receipt`** (`receipts`) — رسید داخلی و خارجی
    - `id` (UUID, PK)
    - `buildingId` (UUID, FK → `Building`)
    - `receiptNumber` (String, Unique, Required) — مثلاً `R-1405-0001`
    - `type` (`ReceiptType`: `INTERNAL` | `EXTERNAL`)
    - `transactionId` (UUID?, FK → `Transaction`)
    - `unitId` (UUID?, FK → `Unit`)
    - `issuedAt` (Date, Required)
    - `payerName` (String, Required)
    - `receiverName` (String, Required)
    - `amount` (BigInt, Required, Check `> 0`) — ریال
    - `amountInWords` (String, Required) — تولید و تثبیت‌شده در زمان صدور
    - `subject` (String, Required) — بابت
    - `paymentMethod` (`PaymentMethod?`)
    - `trackingNumber` (String?)
    - `description` (String?)
    - `fileDocumentId` (UUID?, FK → `Document`) — فایل اصلی برای رسید خارجی
    - `pdfDocumentId` (UUID?, FK → `Document`) — خروجی PDF رسید داخلی
    - `pngDocumentId` (UUID?, FK → `Document`) — خروجی PNG رسید داخلی
    - `reissueOfReceiptId` (UUID?, FK → `Receipt`) — در صورت صدور مجدد
    - `isActive` (Boolean, default true)
    - `createdAt`, `updatedAt`, `deletedAt`
    - **Index:** `(type, issuedAt)`, `(transactionId)`, `(unitId)`, `(trackingNumber)`
    - *قاعده:* صدور `Receipt` هیچ‌گاه رکورد جدیدی در `Transaction` ایجاد نمی‌کند.

14. **`TransactionDocument`** (`transaction_documents`) — اتصال M:N تراکنش و سند
    - `id` (UUID, PK)
    - `transactionId` (UUID, FK → `Transaction`)
    - `documentId` (UUID, FK → `Document`)
    - `role` (`DocumentRole`, default `OTHER`)
    - `createdAt`
    - **Unique:** `(transactionId, documentId, role)`
    - **Index:** `(documentId)`

---

### ۳.۵. گروه تعمیرات، لاگ، تنظیمات، پشتیبان و ورود اطلاعات

15. **`MaintenanceTask`** (`maintenance_tasks`)
    - `id` (UUID, PK)
    - `buildingId` (UUID, FK → `Building`)
    - `unitId` (UUID?, FK → `Unit`)
    - `title` (String, Required)
    - `description` (String?)
    - `reportedAt` (Date, Required)
    - `assigneeName` (String?) — مسئول پیگیری
    - `status` (`MaintenanceStatus`, default `NEW`)
    - `estimatedCost` (BigInt?) — ریال
    - `finalCost` (BigInt?) — ریال (قابل مقایسه با جمع هزینه‌های متصل)
    - `completedAt` (Date?)
    - `createdAt`, `updatedAt`, `deletedAt`
    - **Index:** `(buildingId, status, reportedAt)`

16. **`AuditLog`** (`audit_logs`)
    - `id` (UUID, PK)
    - `entityType` (String, Required) — مثلاً `Transaction`, `FiscalPeriod`, `Receipt`, `Document`, `BackupLog`
    - `entityId` (String, Required)
    - `action` (String, Required) — `CREATE`, `UPDATE`, `POST`, `VOID`, `CLOSE_PERIOD`, `DELETE_SOFT`, `UPLOAD`, `ISSUE_RECEIPT`, `BACKUP`, `RESTORE`, `IMPORT`
    - `summary` (String, Required) — توضیح کوتاه فارسی
    - `beforeData` (Json?) — بدون فیلدهای حساس
    - `afterData` (Json?) — بدون فیلدهای حساس
    - `createdAt` (DateTime, default now)
    - **Index:** `(entityType, entityId)`, `(action, createdAt)`

17. **`AppSetting`** (`app_settings`)
    - `id` (UUID, PK)
    - `buildingId` (UUID?, FK → `Building`)
    - `key` (String, Required) — مثلاً `display_currency`, `backup_path`, `backup_cron`, `receipt_footer_note`
    - `value` (String, Required)
    - `description` (String?)
    - `updatedAt`
    - **Unique:** `(buildingId, key)`

18. **`BackupLog`** (`backup_logs`)
    - `id` (UUID, PK)
    - `fileName` (String, Required)
    - `filePath` (String, Required)
    - `sizeBytes` (BigInt?)
    - `sha256` (String(64)?)
    - `type` (String, Required) — `MANUAL` | `SCHEDULED` | `PRE_RESTORE_SAFETY`
    - `status` (`BackupStatus`)
    - `includesDb` (Boolean, default true)
    - `includesStorage` (Boolean, default true)
    - `errorMessage` (String?)
    - `startedAt` (DateTime)
    - `completedAt` (DateTime?)
    - `restoredAt` (DateTime?)
    - `createdAt`, `updatedAt`
    - **Index:** `(status, startedAt)`

19. **`ImportBatch`** (`import_batches`)
    - `id` (UUID, PK)
    - `type` (`ImportType`)
    - `fileName` (String, Required)
    - `fileSha256` (String(64), Required)
    - `status` (`ImportStatus`)
    - `totalRows` (Int, default 0)
    - `successRows` (Int, default 0)
    - `skippedRows` (Int, default 0) — ردیف‌های تکراری
    - `errorRows` (Int, default 0)
    - `report` (Json?) — جزئیات خطاها و شماره ردیف‌ها
    - `importedAt` (DateTime?)
    - `createdAt`, `updatedAt`
    - **Index:** `(type, status, createdAt)`, `(fileSha256)`

---

### ۳.۶. دو مدل کمکی سبک و پیشنهادی (برای استحکام تولیدی)

20. **`MaintenanceDocument`** (`maintenance_documents`) *(پیشنهادی)*
    - `id` (UUID, PK)
    - `maintenanceTaskId` (UUID, FK → `MaintenanceTask`)
    - `documentId` (UUID, FK → `Document`)
    - `createdAt`
    - **Unique:** `(maintenanceTaskId, documentId)`
    - *دلیل:* پیوست چند سند به پرونده تعمیرات بدون نگهداری آرایه JSON.

21. **`DocumentSequence`** (`document_sequences`) *(پیشنهادی)*
    - `id` (UUID, PK)
    - `prefix` (String, Required) — مثلاً `PAY`, `EXP`, `INC`, `TRF`, `ADJ`, `R`
    - `fiscalYear` (Int, Required) — سال شمسی
    - `lastValue` (Int, default 0)
    - `updatedAt`
    - **Unique:** `(prefix, fiscalYear)`
    - *دلیل:* تولید اتمیک و بدون تداخل شماره‌های رسمی (مثلاً `R-1405-0001`) داخل همان `$transaction` با `ON CONFLICT ... DO UPDATE`.

---

## ۴. فرمول‌های دقیق محاسبات مالی (Single Source of Truth)

تمام محاسبات زیر روی `BigInt` در سرور اجرا می‌شوند:

### ۴.۱. موجودی حساب (`FinancialAccount`)
$$\text{Balance}(A) = \text{openingBalance}_A + \sum_{\substack{t \in \text{POSTED}\\t.\text{accountId}=A\\t.\text{direction}=\text{IN}\\t.\text{affectsAccountBalance}=\text{true}}} t.\text{amount} - \sum_{\substack{t \in \text{POSTED}\\t.\text{accountId}=A\\t.\text{direction}=\text{OUT}\\t.\text{affectsAccountBalance}=\text{true}}} t.\text{amount} + \sum_{\substack{tr.\text{toAccountId}=A\\tr.tx.\text{status}=\text{POSTED}}} tr.\text{amount} - \sum_{\substack{tr.\text{fromAccountId}=A\\tr.tx.\text{status}=\text{POSTED}}} tr.\text{amount}$$

*(تراکنش‌های `DRAFT`, `UNPAID`, `VOIDED` و `deletedAt IS NOT NULL` هرگز در موجودی وارد نمی‌شوند.)*

### ۴.۲. مانده حساب واحد (کلی و به تفکیک مالک/ساکن)
- **کل بدهی ثبت‌شده:** `TotalCharges` = جمع `UnitCharge.amount` با `status = 'ACTIVE'` و `deletedAt IS NULL`.
- **کل پرداخت‌ها و بستانکاری‌های قبلی:** `TotalCredits` = جمع `Transaction.amount` با `status = 'POSTED'` و `sourceType IN ('UNIT_PAYMENT', 'OPENING_CREDIT')` و `deletedAt IS NULL`.
- **مانده خالص واحد:** `NetBalance = TotalCharges - TotalCredits`
  - اگر `NetBalance > 0` ⇒ واحد **بدهکار** است.
  - اگر `NetBalance < 0` ⇒ واحد **بستانکار** است (`|NetBalance|`).
  - اگر `NetBalance == 0` ⇒ واحد **تسویه** است.
- **تخصیص‌نیافته (بستانکاری آماده تخصیص):**
  `Unallocated(payment) = payment.amount - SUM(active PaymentAllocation.allocatedAmount)`
- **تفکیک مالک / ساکن:**
  فیلتر `UnitCharge.responsiblePartyType = role` و `Transaction.payerRole = role`.

### ۴.۳. گزارش درآمد و هزینه (ضد احتساب دوبل)
- **شارژ دریافتی واحدها:** `SUM(amount)` از `Transaction` با `type = 'INCOME'`, `sourceType = 'UNIT_PAYMENT'`, `status = 'POSTED'`.
- **سایر درآمدها:** `SUM(amount)` از `Transaction` با `type = 'INCOME'`, `sourceType = 'MISC_INCOME'`, `status = 'POSTED'`.
- **مجموع کل درآمدها:** `شارژ دریافتی + سایر درآمدها` (از یک جدول واحد ⇒ احتمال احتساب دوبل = **صفر**).
- **هزینه‌های پرداخت‌شده (نقدی):** `SUM(amount)` از `Transaction` با `type = 'EXPENSE'`, `status = 'POSTED'` (مبنای تاریخ: `paidAt`).
- **هزینه‌های پرداخت‌نشده (تعهدی):** `SUM(amount)` از `Transaction` با `type = 'EXPENSE'`, `status = 'UNPAID'` (مبنای تاریخ: `occurredAt`).
- **انتقال‌های داخلی (`TRANSFER`):** کاملاً خارج از گزارش درآمد و هزینه.

### ۴.۴. سیاست ابطال و اصلاح (جلوگیری از برگشت دوبل)
- **در دوره باز (`OPEN`):**
  - **ابطال:** `status` به `VOIDED` تغییر می‌کند، `voidedAt` و `voidReason` پر می‌شوند و تمام `PaymentAllocation`های فعال مرتبط در همان `$transaction` به `VOIDED` تغییر وضعیت می‌یابند. (چون `VOIDED` از فرمول‌ها خارج است، دیگر سند معکوس ثبت نمی‌شود!)
  - **اصلاح:** پس از ابطال، تراکنش `POSTED` جدید با `correctsTransactionId` اشاره به تراکنش ابطال‌شده ثبت می‌شود.
- **در دوره بسته (`CLOSED`):**
  - تراکنش دوره بسته **دست‌نخورده** باقی می‌ماند. یک تراکنش `ADJUSTMENT` با `correctsTransactionId` و توضیح مستند در **دوره باز جاری** ثبت می‌شود تا صورت‌حساب‌های تاریخی بسته شده هرگز تغییر نکنند.
