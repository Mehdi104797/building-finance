export const UNIT_STATUS_LABELS = {
  ACTIVE: 'فعال',
  VACANT: 'خالی',
  INACTIVE: 'غیرفعال'
}

export const UNIT_PARTY_ROLE_LABELS = {
  OWNER: 'مالک',
  RESIDENT: 'ساکن',
  TENANT: 'مستأجر',
  REPRESENTATIVE: 'نماینده'
}

export const RESPONSIBLE_PARTY_LABELS = {
  OWNER: 'مالک',
  RESIDENT: 'ساکن'
}

export const FISCAL_PERIOD_STATUS_LABELS = {
  OPEN: 'باز',
  CLOSED: 'بسته‌شده'
}

export const ACCOUNT_TYPE_LABELS = {
  CASH: 'صندوق نقدی',
  BANK: 'حساب بانکی',
  OTHER: 'سایر'
}

export const CATEGORY_TYPE_LABELS = {
  INCOME: 'درآمد',
  EXPENSE: 'هزینه'
}

export const TRANSACTION_TYPE_LABELS = {
  INCOME: 'درآمد / دریافت',
  EXPENSE: 'هزینه / پرداخت',
  TRANSFER: 'انتقال بین حساب‌ها',
  ADJUSTMENT: 'عملیات اصلاحی'
}

export const TRANSACTION_SOURCE_LABELS = {
  UNIT_PAYMENT: 'پرداخت واحد',
  MISC_INCOME: 'سایر درآمدها',
  BUILDING_EXPENSE: 'هزینه ساختمان',
  INTERNAL_TRANSFER: 'انتقال داخلی',
  OPENING_CREDIT: 'بستانکاری اولیه',
  MANUAL_ADJUSTMENT: 'اصلاح دستی'
}

export const TRANSACTION_STATUS_LABELS = {
  DRAFT: 'پیش‌نویس',
  UNPAID: 'پرداخت‌نشده',
  POSTED: 'قطعی / پرداخت‌شده',
  VOIDED: 'ابطال‌شده'
}

export const PAYMENT_METHOD_LABELS = {
  CASH: 'نقدی',
  CARD_TO_CARD: 'کارت به کارت',
  BANK_TRANSFER: 'انتقال بانکی',
  OTHER: 'سایر'
}

export const CHARGE_TYPE_LABELS = {
  MONTHLY_CHARGE: 'شارژ ماهانه',
  OPENING_DEBT: 'بدهی قبلی',
  SPECIAL_ASSESSMENT: 'شارژ فوق‌العاده / عمرانی',
  PENALTY: 'جریمه دیرکرد',
  OTHER: 'سایر مطالبات'
}

export const CHARGE_STATUS_LABELS = {
  ACTIVE: 'فعال',
  CANCELLED: 'لغوشده'
}

export const RECEIPT_TYPE_LABELS = {
  INTERNAL: 'رسید داخلی',
  EXTERNAL: 'رسید خارجی'
}

export const DOCUMENT_ROLE_LABELS = {
  RECEIPT: 'رسید',
  GENERATED_PDF: 'PDF رسید داخلی',
  GENERATED_PNG: 'تصویر رسید داخلی',
  INVOICE: 'فاکتور',
  CONTRACT: 'قرارداد',
  OTHER: 'سایر پیوست'
}

export const MAINTENANCE_STATUS_LABELS = {
  NEW: 'جدید',
  REVIEWING: 'در حال بررسی',
  IN_PROGRESS: 'در حال انجام',
  COMPLETED: 'تکمیل‌شده',
  CANCELLED: 'لغوشده'
}

export const IMPORT_TYPE_LABELS = {
  UNITS: 'واحدها',
  PERSONS: 'اشخاص',
  CHARGES: 'بدهی و شارژ',
  PAYMENTS: 'پرداخت‌ها',
  EXPENSES: 'هزینه‌ها',
  INCOMES: 'درآمدها'
}

export const IMPORT_STATUS_LABELS = {
  PREVIEW: 'پیشنمایش',
  COMPLETED: 'تکمیل‌شده',
  PARTIAL: 'نیمه‌کامل',
  FAILED: 'ناموفق',
  CANCELLED: 'لغوشده'
}

export const NOTE_KIND_LABELS = {
  NOTE: 'یادداشت عمومی',
  FINANCIAL_PLAN: 'برنامه مالی',
  BUILDING_PLAN: 'برنامه آینده ساختمان',
  FUTURE_ISSUE: 'مشکل احتمالی آینده',
  DUTY: 'وظیفه فرد'
}

export const NOTE_PRIORITY_LABELS = {
  NORMAL: 'عادی',
  HIGH: 'مهم',
  URGENT: 'فوری'
}

export const NOTE_STATUS_LABELS = {
  PENDING: 'در انتظار',
  IN_PROGRESS: 'در حال انجام',
  DONE: 'انجام‌شده'
}

export const CONTACT_GROUP_LABELS = {
  GUARD: 'نگهبان / سرایدار',
  BOARD: 'اعضای هیئت‌مدیره',
  FACILITY: 'آسانسور و تأسیسات',
  CONTRACTOR: 'پیمانکاران',
  EMERGENCY: 'اورژانس و خدمات',
  OTHER: 'سایر'
}

export const PERSIAN_MONTHS = [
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

export const ALLOWED_UPLOAD_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'application/pdf'
]

export const ALLOWED_UPLOAD_EXTENSIONS = ['jpg', 'jpeg', 'png', 'pdf']

export const NAV_ITEMS = [
  { label: 'داشبورد', to: '/', icon: 'i-lucide-layout-dashboard' },
  { label: 'واحدها', to: '/units', icon: 'i-lucide-building-2' },
  { label: 'کارت‌های بانکی واحدها', to: '/persons', icon: 'i-lucide-credit-card' },
  { label: 'واریزی‌ها', to: '/payments', icon: 'i-lucide-hand-coins' },
  { label: 'شارژ و بدهی', to: '/charges', icon: 'i-lucide-receipt-text' },
  { label: 'هزینه‌ها', to: '/expenses', icon: 'i-lucide-wallet' },
  { label: 'درآمدها', to: '/incomes', icon: 'i-lucide-trending-up' },
  { label: 'رسیدها و اسناد', to: '/receipts', icon: 'i-lucide-file-check-2' },
  { label: 'حساب‌ها', to: '/accounts', icon: 'i-lucide-landmark' },
  { label: 'گردش مالی', to: '/transactions', icon: 'i-lucide-arrow-left-right' },
  { label: 'گزارش‌ها', to: '/reports', icon: 'i-lucide-bar-chart-3' },
  { label: 'تعمیرات', to: '/maintenance', icon: 'i-lucide-wrench' },
  { label: 'دفترچه مدیریت', to: '/notes', icon: 'i-lucide-notebook-pen' },
  { label: 'ورود اطلاعات', to: '/imports', icon: 'i-lucide-file-spreadsheet' },
  { label: 'پشتیبان‌گیری', to: '/backups', icon: 'i-lucide-database-backup' },
  { label: 'تنظیمات', to: '/settings', icon: 'i-lucide-settings' }
]
