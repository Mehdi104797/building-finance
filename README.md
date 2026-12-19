# سامانه مدیریت مالی ساختمان (`building-finance`)

نرم‌افزار محلی، آفلاین و فارسی (RTL) برای مدیریت امور مالی یک ساختمان مسکونی روی ویندوز.

## مشخصات فنی
- **Frontend:** Nuxt 4، Vue 3 (JavaScript خالص بدون TypeScript)، Nuxt UI v4، Tailwind CSS v4، آیکون‌های محلی Lucide و فونت محلی Vazirmatn
- **Backend:** Nitro REST API با معماری Modular Monolith (`Validator → Service → Repository → Prisma`)
- **Database:** PostgreSQL 16 + Prisma ORM 6 (`BigInt` به واحد ریال، تاریخ‌های میلادی استاندارد در دیتابیس)
- **اسناد و خروجی‌ها:** Playwright (`channel: 'msedge'` محلی و آفلاین) برای تولید PNG/PDF از یک قالب HTML مشترک، ExcelJS برای ورود و خروج Excel راست‌به‌چپ، و SHA-256 برای تشخیص فایل تکراری

---

## پیش‌نیازها روی ویندوز
1. **Node.js 22+** (نصب‌شده روی سیستم)
2. **PostgreSQL 16** (قابل نصب با دستور زیر در PowerShell دارای دسترسی Administrator یا از سایت رسمی PostgreSQL):
   ```powershell
   winget install --id PostgreSQL.PostgreSQL.16 --exact
   ```
   هنگام نصب، رمز کاربر `postgres` را یادداشت کنید و پورت پیش‌فرض `5432` را حفظ نمایید.
3. **Microsoft Edge** (به صورت پیش‌فرض روی ویندوز نصب است — برای تولید PNG و PDF رسیدها بدون دانلود Chromium اضافه).

---

## راه‌اندازی اولیه
1. کپی فایل تنظیمات محیطی:
   ```powershell
   copy .env.example .env
   ```
   سپس مقدار `DATABASE_URL` و `DATABASE_URL_TEST` را با رمز PostgreSQL خود تکمیل کنید.

2. ساخت دیتابیس در PostgreSQL:
   ```sql
   CREATE DATABASE building_finance;
   CREATE DATABASE building_finance_test;
   ```

3. نصب وابستگی‌ها (در صورت نصب‌نبودن):
   ```bash
   npm install
   ```

4. تولید Prisma Client، اجرای Migration اولیه و اعمال قیود تکمیلی SQL:
   ```bash
   npm run db:generate
   npm run db:migrate
   ```
   *(پس از Migration اولیه، فایل `prisma/sql/constraints.sql` را نیز در Migration یا با `psql` اعمال کنید.)*

5. درج داده‌های پایه (کاملاً idempotent و بدون حذف اطلاعات قبلی):
   ```bash
   npm run db:seed
   ```

---

## اجرای روزمره
```bash
npm run dev      # محیط توسعه روی http://127.0.0.1:3000
npm run build    # بیلد نسخه نهایی
npm run start    # اجرای نسخه Production
npm run test     # اجرای تست‌ها
npm run db:studio # مشاهده و مدیریت دیتابیس
```

یا برای اجرای سریع با یک کلیک، از فایل `scripts/start.bat` استفاده کنید.

---

## پشتیبان‌گیری و بازیابی (Backup & Restore)
- پشتیبان‌گیری دستی از طریق صفحه **«پشتیبان‌گیری»** در برنامه انجام می‌شود و یک بسته ZIP قابل حمل شامل:
  - `database.dump` (`pg_dump` با فرمت custom)
  - تمام فایل‌های `storage/receipts/` و `storage/documents/`
  - `settings-snapshot.json`
  - `manifest.json` همراه هش **SHA-256** تمام فایل‌ها
  تولید می‌کند.
- برای زمان‌بندی در ویندوز می‌توانید اسکریپت `scripts/backup.ps1` را در **Windows Task Scheduler** ثبت کنید.
- پیش از هر Restore، سلامت فایل‌ها با SHA-256 بررسی شده و یک **بکاپ ایمنی خودکار** از وضعیت فعلی گرفته می‌شود.

---

## مستندات معماری و طراحی
- [تحلیل نیازمندی‌ها](docs/requirements.md)
- [معماری سامانه](docs/architecture.md)
- [طراحی دیتابیس](docs/database-design.md)
- [نقشه راه و مدیریت ریسک](docs/implementation-plan.md)
