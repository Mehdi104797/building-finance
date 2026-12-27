# سامانه مدیریت مالی ساختمان (`building-finance`)

نرم‌افزار محلی، آفلاین و فارسی (**RTL**) برای مدیریت امور مالی یک ساختمان مسکونی روی سیستم‌عامل **Windows**.

---

## ویژگی‌های کلیدی پیاده‌سازی‌شده
- **معماری یکپارچه:** Nuxt 4 + Vue 3 (JavaScript خالص بدون TypeScript) + Nuxt UI v4 + Tailwind CSS v4 + Nitro REST API
- **دیتابیس:** PostgreSQL 16 + Prisma ORM 6 (ذخیره مبالغ به صورت `BigInt` ریال، تاریخ‌های استاندارد میلادی در دیتابیس، تاریخچه مالکیت/سکونت و قیود یکتایی/سلامت SQL)
- **آفلاین ۱۰۰٪ در اجرای عادی:** فونت محلی **Vazirmatn** و آیکون‌های محلی **Lucide**
- **ورود هوشمند از Excel:**
  - ورود واحدها همراه نام و شماره تماس مالک و ساکن (`/units`)
  - ورود اشخاص و استخراج کارت/حساب/شبای واریزکننده‌ها از اکسل صورت‌حساب بانک مهر ایران (`/persons`)
  - ورود یکپارچه صورت‌حساب بانک با دو جدول جداگانه **واریزی‌ها** (ستون مجزای مالک/ساکن، توضیحات، پیشنهاد هوشمند کارت، تشخیص کارت مشترک چندواحده، تقسیم واریزی بین واحد + درآمد متفرقه، چشم‌پوشی قابل تنظیم از واریزی‌های آپارتمانا/مکعب هوشمند پویا) و **هزینه‌ها / برداشت‌ها** (`/imports` و `/payments` و `/expenses`)
  - **پرونده بدهی واحدها (`/debts`):** به‌روزرسانی فقط از طریق آپلود اکسل بدهکاران آپارتمانا، نمایش ریز اقلام بدهی ساکن و مالک، هشدار اختلاف جمع و مرتب‌سازی `BigInt` صعودی/نزولی (کاملاً مستقل از تراکنش‌های مالی)
- **کارت‌های بانکی واحدها:** تعریف چندین کارت برای هر واحد به تفکیک **مالک** و **ساکن** با تشخیص خودکار نام بانک
- **دفتر کل و عملیات مالی:** ثبت واریزی واحدها، هزینه‌ها با تفکیک تاریخ وقوع و پرداخت و مدیریت دسته‌بندی‌ها، درآمدهای متفرقه ضد ثبت دوبل، انتقال بین حساب‌ها، ابطال و عملیات اصلاحی
- **رسیدها و اسناد:** صدور رسید داخلی در دو قالب **رسید دریافت وجه تفکیکی** و **صورت‌جلسه هزینه / گواهی خرید بدون فاکتور** با امضاکنندگان پویا (مدیر + شاهدان با نام تایپی یا خط‌چین دستی)، حذف خودکار فیلدهای خالی از چاپ، خروجی تک‌صفحه‌ای **PNG و PDF** (با Microsoft Edge محلی) و آپلود رسید خارجی با کنترل **Magic Bytes** و تشخیص تکراری **SHA-256**
- **دفترچه مدیریت (`/notes`):** یادداشت‌ها، چک‌لیست‌ها، وظایف و شماره‌های مهم ساختمان با نمایش موارد پین‌شده روی داشبورد
- **تم روشن و تاریک (Light / Dark Mode):** دکمه تغییر تم در هدر بالا با ذخیره انتخاب کاربر در مرورگر
- **گزارش‌ها، بستن ماه، پاک‌سازی بخش‌بندی‌شده یا کامل داده‌ها در تنظیمات (`/settings`) و پشتیبان‌گیری کامل (DB + Storage + Manifest SHA-256)**

---

## راهنمای راه‌اندازی کامل روی سیستم جدید (گام‌به‌گام)

### قدم ۱: نصب پیش‌نیازها
روی سیستم ویندوز جدید این موارد باید نصب باشند:
1. **Git:** از سایت رسمی `git-scm.com` یا `winget install --id Git.Git -e`
2. **Node.js نسخه 22 یا بالاتر:**
   ```powershell
   winget install --id OpenJS.NodeJS.LTS -e
   ```
   بررسی نسخه:
   ```powershell
   node -v
   npm -v
   ```
3. **PostgreSQL 16** (در PowerShell با دسترسی **Run as Administrator**):
   ```powershell
   winget install --id PostgreSQL.PostgreSQL.16 --exact
   ```
   > هنگام نصب، پورت پیش‌فرض `5432` را حفظ کنید و رمز کاربر `postgres` را یادداشت نمایید. (در نصب سایلنت `winget` رمز پیش‌فرض معمولاً `postgres` است.)
4. **Microsoft Edge:** به صورت پیش‌فرض روی ویندوز نصب است و برای تولید خروجی **PNG و PDF** رسیدها (بدون دانلود Chromium اضافی) استفاده می‌شود.

---

### قدم ۲: دریافت کد پروژه
```powershell
git clone https://github.com/Mehdi104797/building-finance.git
cd building-finance
```

---

### قدم ۳: ساخت دیتابیس‌ها در PostgreSQL 16
در PowerShell (با `psql`) یا داخل **pgAdmin 4 → Query Tool** دو دیتابیس بسازید:

**روش PowerShell:**
```powershell
& "C:\Program Files\PostgreSQL\16\bin\psql.exe" -U postgres -h 127.0.0.1 -p 5432 -c "CREATE DATABASE building_finance;" -c "CREATE DATABASE building_finance_test;"
```

**یا روش SQL در pgAdmin 4:**
```sql
CREATE DATABASE building_finance;
CREATE DATABASE building_finance_test;
```

---

### قدم ۴: تنظیم فایل `.env`
فایل نمونه را کپی کنید:
```powershell
copy .env.example .env
```
سپس `.env` را باز کرده و به جای `YOUR_PASSWORD` رمز کاربر `postgres` را در هر دو خط قرار دهید:
```env
DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@127.0.0.1:5432/building_finance?schema=public"
DATABASE_URL_TEST="postgresql://postgres:YOUR_PASSWORD@127.0.0.1:5432/building_finance_test?schema=public"
```
> اگر رمز شامل کاراکترهای خاص مانند `@`، `#` یا `:` است، آن را URL-encode کنید (مثلاً `@` → `%40`).

---

### قدم ۵: نصب وابستگی‌ها و راه‌اندازی دیتابیس
به ترتیب دقیق این دستورات را اجرا کنید:
```powershell
npm install
npx prisma generate
npx prisma migrate deploy
npm run db:seed
```
- `npx prisma migrate deploy`: تمام جداول دیتابیس به همراه قیود تکمیلی SQL (Partial Unique Indexها و `CHECK`ها) را دقیقاً مطابق پروژه اصلی می‌سازد.
- `npm run db:seed`: داده‌های پایه (ساختمان پیش‌فرض، دسته‌بندی‌های سیستمی درآمد و هزینه، دوره مالی جاری، صندوق نقدی و تنظیمات پیش‌فرض) را بدون حذف اطلاعات قبلی ایجاد می‌کند.

> اگر از **بکاپ** سیستم قبلی استفاده می‌کنید، پس از ایجاد دیتابیس می‌توانید از بخش **«پشتیبان‌گیری»** یا `pg_restore` دیتابیس و پوشه `storage/` را بازیابی کنید.

---

### قدم ۶: اجرای برنامه
**حالت توسعه (معمولی):**
```powershell
npm run dev
```
سپس مرورگر را روی آدرس زیر باز کنید:
```text
http://127.0.0.1:3000
```

**حالت نهایی (Production - سریع‌تر برای استفاده روزمره):**
```powershell
npm run build
npm run start
```
یا اجرای فایل **`scripts/start.bat`**.

---

## دستورات کاربردی پروژه
| دستور | کاربرد |
| :--- | :--- |
| `npm run dev` | اجرای محیط توسعه روی `127.0.0.1:3000` |
| `npm run build` | بیلد نسخه نهایی Production |
| `npm run start` | اجرای نسخه Production |
| `npm run db:generate` | بازتولید Prisma Client پس از تغییر `schema.prisma` |
| `npm run db:migrate` | ایجاد/اعمال Migration در محیط توسعه |
| `npm run db:migrate:deploy` | اعمال Migrationهای آماده روی سیستم جدید |
| `npm run db:seed` | درج داده‌های پایه (idempotent و امن) |
| `npm run db:studio` | باز کردن محیط گرافیکی مشاهده دیتابیس |
| `npm run test` | اجرای تمام تست‌های واحد |

---

## پشتیبان‌گیری و انتقال اطلاعات به سیستم دیگر (Backup & Restore)
1. در سیستم مبدأ، از منوی **«پشتیبان‌گیری»** یک نسخه پشتیبان دستی بگیرید.
2. فایل `.zip` تولیدشده (شامل `database.dump` + تمام فایل‌های `storage/` + تنظیمات + `manifest.json` با SHA-256) را به سیستم مقصد منتقل کنید.
3. برای زمان‌بندی پشتیبان‌گیری خودکار روی ویندوز، اسکریپت `scripts/backup.ps1` را در **Windows Task Scheduler** تنظیم کنید.

---

## نکات مهم و رفع خطاهای رایج
- **خطای `EPERM: operation not permitted ... query_engine-windows.dll.node` هنگام `prisma generate`:**  
  ابتدا با `Ctrl + C` سرور `npm run dev` را متوقف کنید، سپس `npx prisma generate` را بزنید و دوباره `npm run dev` را اجرا کنید.
- **نشانگر «دیتابیس قطع» در هدر برنامه:**  
  1. مطمئن شوید سرویس `postgresql-x64-16` در `Services` ویندوز در حالت `Running` است.
  2. صحت رمز داخل `.env` را بررسی کنید.
  3. مطمئن شوید `npx prisma migrate deploy` و `npm run db:seed` اجرا شده‌اند.
- **فایل‌های اکسل شخصی:**  
  فایل‌های `docs/*.xlsx` به دلایل حریم خصوصی (شماره تماس و صورت‌حساب‌های واقعی) در `.gitignore` قرار دارند و روی GitHub ارسال نمی‌شوند.

---

## مستندات معماری و طراحی
- [تحلیل نیازمندی‌ها](docs/requirements.md)
- [معماری سامانه](docs/architecture.md)
- [طراحی دیتابیس](docs/database-design.md)
- [نقشه راه و مدیریت ریسک](docs/implementation-plan.md)
