<script setup>
const api = useApi()
const { setCurrency } = useMoneyFormat()

const { data: buildingRes, refresh: refreshBuilding } = await useFetch('/api/building')
const { data: settingsRes, refresh: refreshSettings } = await useFetch('/api/settings')
const { data: statsRes, refresh: refreshStats } = await useFetch('/api/settings/data-stats')

const stats = computed(() => statsRes.value?.data || {})
const resetModalOpen = ref(false)
const resetTarget = ref(null)
const resetConfirmText = ref('')
const resetAccountBalances = ref(false)
const resetting = ref(false)

const resetOptions = [
  {
    scope: 'PAYMENTS_ONLY',
    title: 'فقط واریزی‌های واحدها',
    desc: 'فقط تراکنش‌های واریزی واحدها (و رسیدهای متصل) را حذف می‌کند؛ هزینه‌ها و سایر درآمدها باقی می‌مانند.',
    statKey: 'paymentsCount',
    statLabel: 'واریزی'
  },
  {
    scope: 'EXPENSES_ONLY',
    title: 'فقط هزینه‌های ساختمان',
    desc: 'فقط تراکنش‌های هزینه (و رسیدهای متصل) را حذف می‌کند؛ واریزی‌ها و درآمدها باقی می‌مانند.',
    statKey: 'expensesCount',
    statLabel: 'هزینه'
  },
  {
    scope: 'INCOMES_ONLY',
    title: 'فقط سایر درآمدها',
    desc: 'فقط درآمدهای متفرقه (درآمدهای غیرواریزی واحد) را حذف می‌کند.',
    statKey: 'incomesCount',
    statLabel: 'درآمد'
  },
  {
    scope: 'RECEIPTS_ONLY',
    title: 'فقط رسیدها و فایل‌های پیوست',
    desc: 'فقط رسیدهای داخلی/خارجی و فایل‌های ذخیره شده در storage را حذف می‌کند؛ تراکنش‌ها دست‌نخورده می‌مانند.',
    statKey: 'receiptsCount',
    statLabel: 'رسید'
  },
  {
    scope: 'BANK_STATEMENTS',
    title: 'فقط سابقه اکسل‌های بانک',
    desc: 'فقط سابقه ردیف‌های اکسل صورت‌حساب بانکی را پاک می‌کند تا بتوانید همان فایل را دوباره آزمایش یا وارد کنید.',
    statKey: 'bankEntriesCount',
    statLabel: 'ردیف اکسل'
  },
  {
    scope: 'UNIT_CARDS_ONLY',
    title: 'فقط کارت‌های بانکی واحدها',
    desc: 'تمام شماره‌کارت‌های ثبت‌شده برای مالکین و ساکنین واحدها را حذف می‌کند.',
    statKey: 'unitCardsCount',
    statLabel: 'کارت واحد'
  },
  {
    scope: 'EXPENSE_PAYEES_ONLY',
    title: 'فقط کارت‌های هزینه و پرسنل',
    desc: 'کارت‌های ثبت‌شده برای پرسنل، نگهبان‌ها و پیمانکاران را حذف می‌کند (تراکنش‌های هزینه حفظ می‌شوند).',
    statKey: 'expensePayeesCount',
    statLabel: 'کارت هزینه'
  },
  {
    scope: 'UNITS_ONLY',
    title: 'فقط واحدها',
    desc: 'تمامی واحدها و کارت‌های بانکی متصل به آن‌ها را حذف می‌کند.',
    statKey: 'unitsCount',
    statLabel: 'واحد'
  },
  {
    scope: 'DEBTS_ONLY',
    title: 'فقط پرونده بدهی‌های آپارتمانا',
    desc: 'آخرین فایل بدهی واحدها و ریز اقلام آن را حذف می‌کند.',
    statKey: 'debtsCount',
    statLabel: 'واحد بدهکار'
  },
  {
    scope: 'NOTES_ONLY',
    title: 'فقط یادداشت‌ها و چک‌لیست‌ها',
    desc: 'فقط یادداشت‌های مدیریتی و چک‌لیست‌ها را پاک می‌کند.',
    statKey: 'notesCount',
    statLabel: 'یادداشت'
  },
  {
    scope: 'CONTACTS_ONLY',
    title: 'فقط شماره‌های مهم ساختمان',
    desc: 'فقط لیست شماره‌های تماس مهم (نگهبان، هیئت‌مدیره، تأسیسات و...) را پاک می‌کند.',
    statKey: 'contactsCount',
    statLabel: 'شماره تماس'
  }
]

function openResetModal(option) {
  resetTarget.value = option
  resetConfirmText.value = ''
  resetAccountBalances.value = false
  errorMsg.value = ''
  msg.value = ''
  resetModalOpen.value = true
}

async function executeReset() {
  if (!resetTarget.value || resetConfirmText.value.trim() !== 'حذف') return
  resetting.value = true
  errorMsg.value = ''
  msg.value = ''
  try {
    await api.post('/api/settings/reset-data', {
      scope: resetTarget.value.scope,
      confirmationText: resetConfirmText.value.trim(),
      resetAccountBalances: resetAccountBalances.value
    })
    resetModalOpen.value = false
    msg.value = `عملیات «${resetTarget.value.title}» با موفقیت انجام شد.`
    await Promise.all([refreshStats(), refreshBuilding()])
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    resetting.value = false
  }
}

const saving = ref(false)
const uploading = ref(false)
const msg = ref('')
const errorMsg = ref('')

const buildingForm = reactive({
  name: '',
  address: '',
  floorsCount: 1,
  unitsCount: 0,
  managerName: '',
  managerPhone: '',
  description: ''
})

const displayCurrencySetting = ref('TOMAN')
const receiptFooterNote = ref('')
const apartemanaIbans = ref('IR420610000004001003890980')
const apartemanaKeywords = ref('مکعب هوشمند پویا')

watch(
  buildingRes,
  (res) => {
    const b = res?.data
    if (!b) return
    Object.assign(buildingForm, {
      name: b.name || '',
      address: b.address || '',
      floorsCount: b.floorsCount || 1,
      unitsCount: b.unitsCount || 0,
      managerName: b.managerName || '',
      managerPhone: b.managerPhone || '',
      description: b.description || ''
    })
  },
  { immediate: true }
)

watch(
  settingsRes,
  (res) => {
    const list = res?.data || []
    const curr = list.find((s) => s.key === 'display_currency')?.value
    const footer = list.find((s) => s.key === 'receipt_footer_note')?.value
    const apIbans = list.find((s) => s.key === 'apartemana_ibans')?.value
    const apKw = list.find((s) => s.key === 'apartemana_keywords')?.value
    if (curr) {
      displayCurrencySetting.value = curr
      setCurrency(curr)
    }
    if (footer) receiptFooterNote.value = footer
    if (apIbans) apartemanaIbans.value = apIbans
    if (apKw) apartemanaKeywords.value = apKw
  },
  { immediate: true }
)

async function saveAll() {
  saving.value = true
  msg.value = ''
  errorMsg.value = ''
  try {
    await api.put('/api/building', buildingForm)
    await api.put('/api/settings', {
      settings: [
        { key: 'display_currency', value: displayCurrencySetting.value },
        { key: 'receipt_footer_note', value: receiptFooterNote.value },
        { key: 'apartemana_ibans', value: apartemanaIbans.value },
        { key: 'apartemana_keywords', value: apartemanaKeywords.value }
      ]
    })
    setCurrency(displayCurrencySetting.value)
    msg.value = 'تنظیمات با موفقیت ذخیره شد.'
    await Promise.all([refreshBuilding(), refreshSettings()])
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    saving.value = false
  }
}

async function uploadAsset(kind, event) {
  const file = event?.target?.files?.[0]
  if (!file) return
  uploading.value = true
  errorMsg.value = ''
  msg.value = ''
  try {
    const fd = new FormData()
    fd.append('kind', kind)
    fd.append('file', file)
    await api.post('/api/building/upload-asset', fd)
    msg.value = kind === 'stamp' ? 'تصویر مهر ساختمان ذخیره شد.' : 'تصویر امضای مدیر ذخیره شد.'
    await refreshBuilding()
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    uploading.value = false
  }
}
</script>

<template>
  <div class="space-y-6">
    <SharedPageHeader title="تنظیمات ساختمان و سامانه" description="مشخصات ساختمان، واحد نمایش پول، و تصویر مهر/امضای رسید داخلی" />

    <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
    <UAlert v-if="msg" color="success" :title="msg" />

    <div class="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
      <h3 class="text-sm font-bold">اطلاعات ساختمان</h3>
      <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
        <UFormField label="عنوان ساختمان" required><UInput v-model="buildingForm.name" class="w-full" /></UFormField>
        <UFormField label="نام مدیر ساختمان"><UInput v-model="buildingForm.managerName" class="w-full" /></UFormField>
        <UFormField label="شماره تماس مدیر"><UInput v-model="buildingForm.managerPhone" dir="ltr" class="w-full" /></UFormField>
        <div class="grid grid-cols-2 gap-3">
          <UFormField label="تعداد طبقات"><UInput v-model.number="buildingForm.floorsCount" type="number" min="1" class="w-full" /></UFormField>
          <UFormField label="تعداد واحدها"><UInput v-model.number="buildingForm.unitsCount" type="number" min="0" class="w-full" /></UFormField>
        </div>
      </div>
      <UFormField label="آدرس"><UInput v-model="buildingForm.address" class="w-full" /></UFormField>

      <div class="grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 md:grid-cols-2">
        <UFormField label="واحد نمایش پیش‌فرض مبلغ (ذخیره همیشه ریال)">
          <USelect v-model="displayCurrencySetting" :items="[{ label: 'تومان', value: 'TOMAN' }, { label: 'ریال', value: 'RIAL' }]" class="w-full" />
        </UFormField>
        <UFormField label="متن پانویس رسید داخلی">
          <UInput v-model="receiptFooterNote" class="w-full" />
        </UFormField>
      </div>

      <div class="space-y-3 border-t border-slate-200 pt-4">
        <h4 class="text-xs font-bold text-slate-800">حساب‌ها و درگاه آپارتمانا (گروه نرم‌افزاری مکعب هوشمند پویا)</h4>
        <p class="text-[11px] text-slate-700">
          اگر شماره شبا، کارت، حساب یا نام فرستنده آپارتمانا تغییر کرد، موارد جدید را با کاما یا خط جدید وارد و ذخیره کنید تا در ورود اکسل بانک به‌صورت خودکار تشخیص داده شوند.
        </p>
        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
          <UFormField label="شماره شبا / کارت / حساب‌ها (هر مورد در یک خط یا با کاما)">
            <UTextarea v-model="apartemanaIbans" dir="ltr" :rows="2" placeholder="IR420610000004001003890980" class="w-full font-mono text-xs" />
          </UFormField>
          <UFormField label="کلیدواژه‌های نام فرستنده / توضیحات">
            <UTextarea v-model="apartemanaKeywords" :rows="2" placeholder="مکعب هوشمند پویا" class="w-full text-xs" />
          </UFormField>
        </div>
      </div>

      <div class="flex justify-end">
        <UButton color="primary" icon="i-lucide-save" :loading="saving" @click="saveAll">
          ذخیره تنظیمات
        </UButton>
      </div>
    </div>

    <!-- مهر و امضای رسید داخلی -->
    <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div class="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <h3 class="text-sm font-bold">تصویر مهر ساختمان (رسید داخلی)</h3>
        <img
          v-if="buildingRes?.data?.stampDocumentId"
          :src="`/api/documents/${buildingRes.data.stampDocumentId}/file`"
          alt="مهر ساختمان"
          class="h-24 rounded-lg border border-slate-200 object-contain p-1"
        >
        <input type="file" accept=".jpg,.jpeg,.png" :disabled="uploading" class="block w-full text-xs" @change="(e) => uploadAsset('stamp', e)">
      </div>

      <div class="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <h3 class="text-sm font-bold">تصویر امضای مدیر (رسید داخلی)</h3>
        <img
          v-if="buildingRes?.data?.signatureDocumentId"
          :src="`/api/documents/${buildingRes.data.signatureDocumentId}/file`"
          alt="امضای مدیر"
          class="h-24 rounded-lg border border-slate-200 object-contain p-1"
        >
        <input type="file" accept=".jpg,.jpeg,.png" :disabled="uploading" class="block w-full text-xs" @change="(e) => uploadAsset('signature', e)">
      </div>
    </div>

    <!-- مدیریت و پاک‌سازی داده‌ها -->
    <div class="rounded-2xl border border-rose-200 bg-rose-50/40 p-5 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 class="text-sm font-bold text-rose-900">مدیریت و پاک‌سازی داده‌ها (بخش‌بندی‌شده یا کامل)</h3>
          <p class="mt-0.5 text-xs text-rose-700">
            برای پاک کردن داده‌های تستی یا شروع مجدد، می‌توانید فقط بخش مورد نظر یا کل داده‌های عملیاتی را حذف کنید.
          </p>
        </div>
        <UButton to="/backups" color="neutral" variant="outline" size="xs" icon="i-lucide-database-backup">
          گرفتن پشتیبان قبل از حذف
        </UButton>
      </div>

      <div class="grid grid-cols-1 gap-3 md:grid-cols-2">
        <div
          v-for="opt in resetOptions"
          :key="opt.scope"
          class="flex items-start justify-between gap-3 rounded-xl border border-slate-200 bg-white p-3.5"
        >
          <div class="space-y-1">
            <div class="flex items-center gap-2 text-xs font-bold text-slate-900">
              <span>{{ opt.title }}</span>
              <UBadge size="xs" color="neutral" variant="subtle" class="tabular-nums">
                {{ stats[opt.statKey] ?? 0 }} {{ opt.statLabel }}
              </UBadge>
            </div>
            <p class="text-[11px] leading-5 text-slate-700">{{ opt.desc }}</p>
          </div>
          <UButton
            color="error"
            variant="soft"
            size="xs"
            icon="i-lucide-trash-2"
            class="shrink-0"
            :disabled="(stats[opt.statKey] ?? 0) === 0"
            @click="openResetModal(opt)"
          >
            حذف
          </UButton>
        </div>

        <div class="flex items-start justify-between gap-3 rounded-xl border border-rose-300 bg-white p-3.5">
          <div class="space-y-1">
            <div class="text-xs font-bold text-rose-800">پاک‌سازی کامل همه داده‌های عملیاتی</div>
            <p class="text-[11px] leading-5 text-slate-600">
              همه واحدها، کارت‌ها، تراکنش‌ها، رسیدها، سابقه اکسل‌ها و یادداشت‌ها پاک می‌شوند؛ تنظیمات ساختمان، دسته‌بندی‌ها و حساب‌ها باقی می‌مانند.
            </p>
          </div>
          <UButton
            color="error"
            size="xs"
            icon="i-lucide-alert-triangle"
            class="shrink-0"
            @click="openResetModal({
              scope: 'ALL_OPERATIONAL',
              title: 'پاک‌سازی کامل همه داده‌های عملیاتی',
              desc: 'تمام اطلاعات عملیاتی و فایل‌های رسید پاک می‌شوند و سامانه به حالت اولیه تمیز برمی‌گردد.'
            })"
          >
            حذف کامل
          </UButton>
        </div>
      </div>
    </div>

    <!-- مودال تأیید حذف -->
    <UModal v-model:open="resetModalOpen" :title="resetTarget?.title || 'تأیید حذف داده‌ها'">
      <template #body>
        <div class="space-y-3">
          <UAlert
            color="error"
            variant="subtle"
            icon="i-lucide-alert-triangle"
            title="این عملیات غیرقابل بازگشت است!"
            :description="resetTarget?.desc"
          />
          <UCheckbox
            v-if="resetTarget?.scope === 'ALL_OPERATIONAL'"
            v-model="resetAccountBalances"
            label="صفر کردن موجودی اولیه حساب‌های بانکی و صندوق"
          />
          <UFormField label="برای تأیید نهایی، کلمه «حذف» را تایپ کنید">
            <UInput v-model="resetConfirmText" placeholder="حذف" class="w-full" />
          </UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="resetModalOpen = false">انصراف</UButton>
          <UButton
            color="error"
            icon="i-lucide-trash-2"
            :loading="resetting"
            :disabled="resetConfirmText.trim() !== 'حذف'"
            @click="executeReset"
          >
            تأیید و حذف نهایی
          </UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>
