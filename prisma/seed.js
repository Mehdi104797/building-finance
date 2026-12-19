import { PrismaClient } from '@prisma/client'
import jalaali from 'jalaali-js'

const prisma = new PrismaClient()

const PERSIAN_MONTHS = [
  'فروردین',
  'اردیبهشت',
  'خرداد',
  'تیر',
  'مرداد',
  'شهریور',
  'مهر',
  'آبان',
  'آذر',
  'دی',
  'بهمن',
  'اسفند'
]

const EXPENSE_CATEGORIES = [
  { code: 'EXP_MANAGER_SALARY', name: 'حقوق مدیر', sortOrder: 1 },
  { code: 'EXP_ACCOUNTANT_SALARY', name: 'حقوق حسابدار', sortOrder: 2 },
  { code: 'EXP_CARETAKER_SALARY', name: 'حقوق سرایدار', sortOrder: 3 },
  { code: 'EXP_CLEANING', name: 'نظافت', sortOrder: 4 },
  { code: 'EXP_ELECTRICITY', name: 'برق', sortOrder: 5 },
  { code: 'EXP_WATER', name: 'آب', sortOrder: 6 },
  { code: 'EXP_GAS', name: 'گاز', sortOrder: 7 },
  { code: 'EXP_ELEVATOR', name: 'تعمیر آسانسور', sortOrder: 8 },
  { code: 'EXP_REPAIRS', name: 'تعمیرات ساختمان', sortOrder: 9 },
  { code: 'EXP_INSURANCE', name: 'بیمه', sortOrder: 10 },
  { code: 'EXP_EQUIPMENT', name: 'خرید تجهیزات', sortOrder: 11 },
  { code: 'EXP_OFFICE', name: 'هزینه‌های اداری', sortOrder: 12 },
  { code: 'EXP_OTHER', name: 'سایر', sortOrder: 99 }
]

const INCOME_CATEGORIES = [
  { code: 'INC_UNIT_CHARGE', name: 'شارژ دریافتی واحدها', sortOrder: 1 },
  { code: 'INC_COMMON_RENT', name: 'اجاره مشاعات', sortOrder: 2 },
  { code: 'INC_LATE_PENALTY', name: 'جریمه دیرکرد', sortOrder: 3 },
  { code: 'INC_MISC', name: 'درآمدهای متفرقه', sortOrder: 4 },
  { code: 'INC_OTHER', name: 'سایر دریافت‌ها', sortOrder: 99 }
]

function getJalaliMonthRangeUtc(jy, jm) {
  const days = jalaali.jalaaliMonthLength(jy, jm)
  const startG = jalaali.toGregorian(jy, jm, 1)
  const endG = jalaali.toGregorian(jy, jm, days)
  return {
    startDate: new Date(Date.UTC(startG.gy, startG.gm - 1, startG.gd)),
    endDate: new Date(Date.UTC(endG.gy, endG.gm - 1, endG.gd))
  }
}

async function seed() {
  console.log('شروع Seed پایه سامانه مدیریت مالی ساختمان (idempotent)...')

  // ۱. ساختمان پیش‌فرض (فقط اگر هیچ ساختمانی وجود نداشته باشد)
  let building = await prisma.building.findFirst({
    where: { deletedAt: null },
    orderBy: { createdAt: 'asc' }
  })

  if (!building) {
    building = await prisma.building.create({
      data: {
        name: 'ساختمان مسکونی من',
        address: '',
        floorsCount: 5,
        unitsCount: 0,
        managerName: '',
        managerPhone: '',
        description: 'اطلاعات ساختمان را از بخش تنظیمات تکمیل کنید.'
      }
    })
    console.log('ساختمان پیش‌فرض ایجاد شد:', building.id)
  } else {
    console.log('ساختمان موجود حفظ شد:', building.name)
  }

  // ۲. دسته‌بندی‌های سیستمی هزینه
  for (const cat of EXPENSE_CATEGORIES) {
    const existing = await prisma.financialCategory.findFirst({
      where: {
        buildingId: building.id,
        type: 'EXPENSE',
        code: cat.code,
        deletedAt: null
      }
    })
    if (!existing) {
      await prisma.financialCategory.create({
        data: {
          buildingId: building.id,
          name: cat.name,
          code: cat.code,
          type: 'EXPENSE',
          isSystem: true,
          sortOrder: cat.sortOrder
        }
      })
    }
  }

  // ۳. دسته‌بندی‌های سیستمی درآمد
  for (const cat of INCOME_CATEGORIES) {
    const existing = await prisma.financialCategory.findFirst({
      where: {
        buildingId: building.id,
        type: 'INCOME',
        code: cat.code,
        deletedAt: null
      }
    })
    if (!existing) {
      await prisma.financialCategory.create({
        data: {
          buildingId: building.id,
          name: cat.name,
          code: cat.code,
          type: 'INCOME',
          isSystem: true,
          sortOrder: cat.sortOrder
        }
      })
    }
  }

  // ۴. تنظیمات پیش‌فرض (بدون بازنویسی مقادیر تغییریافته کاربر)
  const defaultSettings = [
    { key: 'display_currency', value: 'TOMAN', description: 'واحد نمایش پیش‌فرض مبالغ (TOMAN | RIAL)' },
    { key: 'default_charge_responsible', value: 'RESIDENT', description: 'مسئول پیش‌فرض شارژ ماهانه (RESIDENT | OWNER)' },
    { key: 'default_allocation_mode', value: 'FIFO', description: 'روش پیش‌فرض تخصیص پرداخت (FIFO | MANUAL)' },
    { key: 'receipt_footer_note', value: 'این رسید توسط سامانه مدیریت مالی ساختمان صادر شده است.', description: 'متن پانویس رسید داخلی' },
    { key: 'backup_dir', value: './storage/backups', description: 'مسیر ذخیره پیش‌فرض فایل‌های پشتیبان' },
    { key: 'backup_cron', value: '', description: 'الگوی زمان‌بندی پشتیبان‌گیری خودکار' }
  ]

  for (const s of defaultSettings) {
    await prisma.appSetting.upsert({
      where: {
        buildingId_key: {
          buildingId: building.id,
          key: s.key
        }
      },
      update: {},
      create: {
        buildingId: building.id,
        key: s.key,
        value: s.value,
        description: s.description
      }
    })
  }

  // ۵. ایجاد دوره مالی جاری شمسی (در صورت نبودن)
  const now = new Date()
  const jNow = jalaali.toJalaali(now.getUTCFullYear(), now.getUTCMonth() + 1, now.getUTCDate())
  const { startDate, endDate } = getJalaliMonthRangeUtc(jNow.jy, jNow.jm)
  const title = `${PERSIAN_MONTHS[jNow.jm - 1]} ${jNow.jy}`

  await prisma.fiscalPeriod.upsert({
    where: {
      buildingId_year_month: {
        buildingId: building.id,
        year: jNow.jy,
        month: jNow.jm
      }
    },
    update: {},
    create: {
      buildingId: building.id,
      year: jNow.jy,
      month: jNow.jm,
      title,
      startDate,
      endDate,
      status: 'OPEN'
    }
  })

  // ۶. صندوق نقدی اولیه (فقط اگر هیچ حسابی تعریف نشده باشد)
  const accountsCount = await prisma.financialAccount.count({
    where: { buildingId: building.id, deletedAt: null }
  })
  if (accountsCount === 0) {
    await prisma.financialAccount.create({
      data: {
        buildingId: building.id,
        title: 'صندوق نقدی ساختمان',
        type: 'CASH',
        openingBalance: 0n,
        openingDate: startDate,
        description: 'صندوق پیش‌فرض (موجودی اولیه را در بخش حساب‌ها تنظیم کنید).'
      }
    })
  }

  console.log('Seed با موفقیت و بدون حذف داده‌های قبلی پایان یافت.')
}

seed()
  .catch((err) => {
    console.error('خطا در اجرای Seed:', err)
    process.exit(1)
  })
  .finally(async () => {
    await prisma.$disconnect()
  })
