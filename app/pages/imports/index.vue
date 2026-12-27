<script setup>
import { IMPORT_TYPE_LABELS, RESPONSIBLE_PARTY_LABELS } from '#shared/constants/index.js'
import { formatCardNumber } from '#shared/utils/bank-card.js'

const api = useApi()
const activeTab = ref('bank')
const bankSection = ref('deposits') // deposits | expenses

// داده‌های مشترک برای انتساب به واحد و حساب مقصد
const { data: unitsRes } = await useFetch('/api/units', { query: { pageSize: 200 } })
const { data: accountsRes } = await useFetch('/api/accounts')
const { data: expCatsRes } = await useFetch('/api/categories', { query: { type: 'EXPENSE' } })

const unitItems = computed(() =>
  (unitsRes.value?.data || []).map((u) => ({
    label: `واحد ${u.unitNumber}${u.ownerName ? ` — ${u.ownerName}` : ''}`,
    value: u.id
  }))
)
const accountItems = computed(() => (accountsRes.value?.data || []).map((a) => ({ label: a.title, value: a.id })))
const expCatItems = computed(() => (expCatsRes.value?.data || []).map((c) => ({ label: c.name, value: c.id })))
const roleItems = Object.entries(RESPONSIBLE_PARTY_LABELS).map(([value, label]) => ({ value, label }))

// ==========================================
// تب ۱: تحلیل و ثبت صورت‌حساب بانکی (واریزها + برداشت‌ها)
// ==========================================
const bankFile = ref(null)
const bankLoading = ref(false)
const bankSaving = ref(false)
const bankError = ref('')
const bankSuccess = ref('')
const bankPreview = ref(null)
const bankRows = ref([])

const expPreview = ref(null)
const expRows = ref([])
const expOnlyNew = ref(true)
const expSaving = ref(false)
const expError = ref('')
const expSuccess = ref('')

const onlyRemaining = ref(true)
const hideSharedGateway = ref(true)
const createPayments = ref(true)
const targetAccountId = ref('')
const kindFilter = ref('ALL')

watch(accountsRes, (res) => {
  if (!targetAccountId.value && res?.data?.length) {
    const bankAcc = res.data.find((a) => a.type === 'BANK') || res.data[0]
    targetAccountId.value = bankAcc.id
  }
}, { immediate: true })

function onBankFileChange(e) {
  bankFile.value = e?.target?.files?.[0] || null
  bankPreview.value = null
  bankRows.value = []
  expPreview.value = null
  expRows.value = []
  bankError.value = ''
  bankSuccess.value = ''
  expError.value = ''
  expSuccess.value = ''
}

async function analyzeBankExcel() {
  if (!bankFile.value) {
    bankError.value = 'ابتدا فایل Excel صورت‌حساب بانکی (.xlsx) را انتخاب کنید.'
    return
  }
  bankLoading.value = true
  bankError.value = ''
  bankSuccess.value = ''
  expError.value = ''
  expSuccess.value = ''
  try {
    const fd1 = new FormData()
    fd1.append('file', bankFile.value)
    const fd2 = new FormData()
    fd2.append('file', bankFile.value)

    const [depRes, expRes] = await Promise.all([
      api.post('/api/imports/bank-statement/preview', fd1),
      api.post('/api/expenses/import/preview', fd2)
    ])
    bankPreview.value = depRes.data
    bankRows.value = (depRes.data.rows || []).map((r) => ({ ...r, isMiscIncome: false, isSplit: false, splitIncomeAmount: '', splitIncomeTitle: '', note: '' }))
    expPreview.value = expRes.data
    expRows.value = (expRes.data.rows || []).map((r) => ({ ...r }))
  } catch (err) {
    bankError.value = err.message
  } finally {
    bankLoading.value = false
  }
}

const filteredExpRows = computed(() =>
  expRows.value.filter((r) => !(expOnlyNew.value && r.alreadySaved))
)

const selectedExpRows = computed(() =>
  expRows.value.filter((r) => r.selected && !r.alreadySaved)
)

const allFilteredExpSelected = computed({
  get: () => {
    const selectable = filteredExpRows.value.filter((r) => !r.alreadySaved)
    return selectable.length > 0 && selectable.every((r) => r.selected)
  },
  set: (val) => {
    for (const r of filteredExpRows.value) {
      if (!r.alreadySaved) r.selected = val
    }
  }
})

async function commitExpenseRows() {
  const chosen = selectedExpRows.value
  if (chosen.length === 0) {
    expError.value = 'حداقل یک برداشت را برای ثبت به‌عنوان هزینه انتخاب کنید.'
    return
  }
  if (!targetAccountId.value) {
    expError.value = 'انتخاب حساب پرداخت‌کننده الزامی است.'
    return
  }
  const missingTitle = chosen.find((r) => !r.title || r.title.trim().length < 2)
  if (missingTitle) {
    expError.value = `لطفاً عنوان هزینه را برای ردیف ${missingTitle.rowNumber} تکمیل کنید.`
    return
  }
  expSaving.value = true
  expError.value = ''
  expSuccess.value = ''
  try {
    const res = await api.post('/api/expenses/import/commit', {
      accountId: targetAccountId.value,
      rows: chosen.map((r) => ({
        fingerprint: r.fingerprint,
        statementAccount: expPreview.value.statementAccount || null,
        rowNumber: r.rowNumber,
        transferKind: r.transferKind,
        amount: r.amount,
        occurredAt: r.occurredAt,
        transactionTimeText: r.transactionTimeText,
        sourceCard: r.sourceCard,
        destinationCard: r.destinationCard,
        destinationAccount: r.destinationAccount,
        trackingCode: r.trackingCode,
        billId: r.billId,
        payId: r.payId,
        rawDescription: r.rawDescription,
        title: r.title,
        categoryId: r.categoryId,
        counterpartyName: r.counterpartyName || '',
        paymentMethod: r.paymentMethod || 'BANK_TRANSFER',
        note: r.note || '',
        expensePayeeId: r.expensePayeeId || null,
        savePayeeCard: Boolean(r.savePayeeCard)
      }))
    })
    expSuccess.value = `ذخیره انجام شد: ${res.data.createdCount ?? chosen.length} هزینه جدید ثبت شد.`
    await analyzeBankExcel()
  } catch (err) {
    expError.value = err.message
  } finally {
    expSaving.value = false
  }
}

const hiddenGatewayCount = computed(() =>
  bankRows.value.filter((r) => r.isSharedGateway && r.status !== 'ALREADY_SAVED').length
)

const filteredBankRows = computed(() =>
  bankRows.value.filter((r) => {
    if (onlyRemaining.value && r.status === 'ALREADY_SAVED') return false
    if (hideSharedGateway.value && r.isSharedGateway) return false
    if (kindFilter.value && kindFilter.value !== 'ALL' && r.transferKind !== kindFilter.value) return false
    return true
  })
)

const selectedBankRows = computed(() =>
  bankRows.value.filter((r) => r.selected && r.status !== 'ALREADY_SAVED')
)

const allFilteredSelected = computed({
  get: () => {
    const selectable = filteredBankRows.value.filter((r) => r.status !== 'ALREADY_SAVED')
    return selectable.length > 0 && selectable.every((r) => r.selected)
  },
  set: (val) => {
    for (const r of filteredBankRows.value) {
      if (r.status !== 'ALREADY_SAVED') r.selected = val
    }
  }
})

// وقتی کاربر واحدی انتخاب می‌کند، به صورت خودکار تیک ذخیره ردیف روشن می‌شود
function onUnitSelected(row, unitId) {
  const cleanId = !unitId || unitId === 'NONE' ? '' : unitId
  row.unitId = cleanId
  if (cleanId) row.selected = true
}

function toggleBankSplit(row) {
  row.isSplit = !row.isSplit
  if (row.isSplit) {
    row.isMiscIncome = false
    row.selected = true
  } else {
    row.splitIncomeAmount = ''
    row.splitIncomeTitle = ''
  }
}

function bankRemainingUnitAmount(row) {
  const total = BigInt(row.amount || 0)
  const inc = row.splitIncomeAmount && /^\d+$/.test(String(row.splitIncomeAmount)) ? BigInt(row.splitIncomeAmount) : 0n
  const rem = total - inc
  return (rem > 0n ? rem : 0n).toString()
}

// وقتی کارتی برای یک واحد انتخاب شد، اگر همان شماره کارت در ردیف‌های دیگر هم هست پیشنهاد بده
function applyCardUnitToMatchingRows(row) {
  if (!row.sourceCard || !row.unitId) return
  let applied = 0
  for (const other of bankRows.value) {
    if (other.fingerprint !== row.fingerprint && other.status !== 'ALREADY_SAVED' && other.sourceCard === row.sourceCard && !other.unitId) {
      other.unitId = row.unitId
      other.partyType = row.partyType
      other.selected = true
      applied += 1
    }
  }
  if (applied > 0) {
    bankSuccess.value = `این شماره کارت در ${applied} ردیف دیگر نیز برای همین واحد تنظیم شد.`
  }
}

async function commitBankRows() {
  const chosen = selectedBankRows.value
  if (chosen.length === 0) {
    bankError.value = 'حداقل یک ردیف را برای ذخیره انتخاب کنید.'
    return
  }
  if (createPayments.value && !targetAccountId.value) {
    bankError.value = 'برای ثبت هم‌زمان پرداخت در دفتر مالی، حساب مقصد را انتخاب کنید.'
    return
  }
  bankSaving.value = true
  bankError.value = ''
  bankSuccess.value = ''
  try {
    const res = await api.post('/api/imports/bank-statement/commit', {
      accountId: createPayments.value ? targetAccountId.value : null,
      createPayments: createPayments.value,
      rows: chosen.map((r) => ({
        fingerprint: r.fingerprint,
        statementAccount: bankPreview.value.statementAccount || null,
        rowNumber: r.rowNumber,
        transferKind: r.transferKind,
        amount: r.amount,
        occurredAt: r.occurredAt,
        transactionTimeText: r.transactionTimeText,
        sourceCard: r.sourceCard,
        destinationCard: r.destinationCard,
        sourceAccount: r.sourceAccount,
        destinationAccount: r.destinationAccount,
        sourceIban: r.sourceIban,
        trackingCode: r.trackingCode,
        depositOrderNo: r.depositOrderNo,
        senderName: r.senderName,
        rawDescription: r.rawDescription,
        unitId: r.unitId || null,
        partyType: r.partyType || 'RESIDENT',
        saveCardToUnit: Boolean(r.saveCardToUnit),
        isMiscIncome: Boolean(r.isMiscIncome),
        splitIncomeAmount: r.isSplit && r.splitIncomeAmount ? String(r.splitIncomeAmount) : null,
        splitIncomeTitle: r.isSplit ? (r.splitIncomeTitle || '') : '',
        note: r.note || ''
      }))
    })
    bankSuccess.value = `ذخیره انجام شد: ${res.data.savedCount} ردیف، ${res.data.cardsAdded} کارت جدید، ${res.data.paymentsCreated} واریزی واحد، ${res.data.incomesCreated || 0} درآمد.`
    // تازه‌سازی وضعیت ردیف‌ها در جدول (موارد ذخیره‌شده خودکار از لیست باقی‌مانده مخفی می‌شوند)
    await analyzeBankExcel()
  } catch (err) {
    bankError.value = err.message
  } finally {
    bankSaving.value = false
  }
}

// ==========================================
// تب ۲: پیش‌نمایش عمومی Excel
// ==========================================
const importType = ref('UNITS')
const selectedFile = ref(null)
const preview = ref(null)
const loading = ref(false)
const errorMsg = ref('')
const typeItems = Object.entries(IMPORT_TYPE_LABELS).map(([value, label]) => ({ value, label }))

function onFileChange(e) {
  selectedFile.value = e?.target?.files?.[0] || null
  preview.value = null
}

async function runPreview() {
  if (!selectedFile.value) {
    errorMsg.value = 'ابتدا یک فایل .xlsx انتخاب کنید.'
    return
  }
  loading.value = true
  errorMsg.value = ''
  try {
    const fd = new FormData()
    fd.append('file', selectedFile.value)
    fd.append('type', importType.value)
    const res = await api.post('/api/imports/preview', fd)
    preview.value = res.data
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    loading.value = false
  }
}

const kindItems = [
  { label: 'همه انواع واریز', value: 'ALL' },
  { label: 'کارت به کارت', value: 'CARD_TO_CARD' },
  { label: 'انتقال از سپرده', value: 'ACCOUNT_TRANSFER' },
  { label: 'دستور پرداخت (شبا/پایا)', value: 'PAYMENT_ORDER' }
]
</script>

<template>
  <div class="space-y-5">
    <SharedPageHeader
      title="ورود اطلاعات و صورت‌حساب بانکی"
      description="یک‌بار اکسل صورت‌حساب بانک را آپلود کنید تا واریزی‌ها (با امکان علامت‌زدن به‌عنوان درآمد) و هزینه‌ها (برداشت‌ها) جداگانه نمایش داده شوند"
    />

    <div class="flex gap-2">
      <UButton
        :color="activeTab === 'bank' ? 'primary' : 'neutral'"
        :variant="activeTab === 'bank' ? 'solid' : 'outline'"
        size="sm"
        icon="i-lucide-landmark"
        @click="activeTab = 'bank'"
      >
        صورت‌حساب بانکی (واریزی + هزینه)
      </UButton>
      <UButton
        :color="activeTab === 'generic' ? 'primary' : 'neutral'"
        :variant="activeTab === 'generic' ? 'solid' : 'outline'"
        size="sm"
        icon="i-lucide-file-spreadsheet"
        @click="activeTab = 'generic'"
      >
        پیش‌نمایش عمومی Excel
      </UButton>
    </div>

    <!-- تب ۱: صورت‌حساب بانکی -->
    <div v-if="activeTab === 'bank'" class="space-y-4">
      <UAlert v-if="bankError" color="error" :title="bankError" />
      <UAlert v-if="bankSuccess" color="success" :title="bankSuccess" />

      <div class="rounded-2xl border border-slate-200 bg-white p-5">
        <div class="flex flex-wrap items-end gap-4">
          <UFormField label="فایل Excel صورت‌حساب بانک (مثلاً خروجی همراه‌بانک مهر ایران)" class="min-w-72 flex-1">
            <input type="file" accept=".xlsx" class="block w-full text-xs text-slate-600" @change="onBankFileChange">
          </UFormField>
          <UButton color="primary" icon="i-lucide-scan-search" :loading="bankLoading" @click="analyzeBankExcel">
            استخراج واریزی‌ها و هزینه‌ها
          </UButton>
        </div>
        <p class="mt-2 text-[11px] text-slate-700">
          ردیف‌های «واریز» و «برداشت» هم‌زمان استخراج می‌شوند و در دو جدول جداگانه برای بررسی و تأیید نمایش داده می‌شوند.
        </p>
      </div>

      <template v-if="bankPreview">
        <!-- سوئیچ بین جدول واریزی‌ها و جدول هزینه‌ها -->
        <div class="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
          <UButton
            :color="bankSection === 'deposits' ? 'primary' : 'neutral'"
            :variant="bankSection === 'deposits' ? 'solid' : 'outline'"
            size="sm"
            icon="i-lucide-hand-coins"
            @click="bankSection = 'deposits'"
          >
            واریزی‌ها ({{ bankPreview.summary.remainingCount }} جدید / {{ bankPreview.summary.totalDeposits }} کل)
          </UButton>
          <UButton
            :color="bankSection === 'expenses' ? 'warning' : 'neutral'"
            :variant="bankSection === 'expenses' ? 'solid' : 'outline'"
            size="sm"
            icon="i-lucide-wallet"
            @click="bankSection = 'expenses'"
          >
            هزینه‌ها / برداشت‌ها ({{ expPreview?.summary?.newWithdrawalsCount ?? 0 }} جدید / {{ expPreview?.summary?.totalWithdrawals ?? 0 }} کل)
          </UButton>
        </div>

        <template v-if="bankSection === 'deposits'">
        <!-- خلاصه آماری -->
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div class="rounded-xl border border-slate-200 bg-white p-3 text-center">
            <div class="text-[11px] text-slate-700">کل واریزها</div>
            <div class="mt-1 text-lg font-bold tabular-nums">{{ bankPreview.summary.totalDeposits }}</div>
          </div>
          <div class="rounded-xl border border-slate-200 bg-white p-3 text-center">
            <div class="text-[11px] text-slate-700">ثبت‌شده قبلی (مخفی)</div>
            <div class="mt-1 text-lg font-bold tabular-nums text-slate-700">{{ bankPreview.summary.alreadySavedCount }}</div>
          </div>
          <div class="rounded-xl border border-teal-200 bg-teal-50 p-3 text-center">
            <div class="text-[11px] text-teal-700">شناسایی‌شده با کارت/سابقه</div>
            <div class="mt-1 text-lg font-bold tabular-nums text-teal-800">{{ bankPreview.summary.autoMatchedCount }}</div>
          </div>
          <div class="rounded-xl border border-amber-200 bg-amber-50 p-3 text-center">
            <div class="text-[11px] text-amber-700">باقی‌مانده (نیاز به تعیین واحد)</div>
            <div class="mt-1 text-lg font-bold tabular-nums text-amber-800">{{ bankPreview.summary.remainingCount }}</div>
          </div>
          <div class="rounded-xl border border-slate-200 bg-white p-3 text-center">
            <div class="text-[11px] text-slate-700">برداشت‌های نادیده‌گرفته‌شده</div>
            <div class="mt-1 text-lg font-bold tabular-nums text-slate-600">{{ bankPreview.withdrawalsSkipped }}</div>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
          <div class="flex flex-wrap items-center gap-4">
            <UCheckbox v-model="onlyRemaining" label="فقط موارد ثبت‌نشده / باقی‌مانده" />
            <UCheckbox v-model="hideSharedGateway" :label="`چشم‌پوشی از آپارتمانا / مکعب هوشمند پویا (${hiddenGatewayCount})`" />
            <USelect v-model="kindFilter" :items="kindItems" size="xs" class="w-48" />
            <UButton to="/settings" color="neutral" variant="ghost" size="xs" icon="i-lucide-settings">
              تنظیم حساب‌های آپارتمانا
            </UButton>
          </div>
          <div class="flex flex-wrap items-center gap-3">
            <UCheckbox v-model="createPayments" label="ثبت هم‌زمان پرداخت در دفتر مالی" />
            <USelect
              v-if="createPayments"
              v-model="targetAccountId"
              :items="accountItems"
              size="xs"
              placeholder="حساب مقصد"
              class="w-48"
            />
            <UButton
              color="primary"
              size="sm"
              icon="i-lucide-check"
              :loading="bankSaving"
              :disabled="selectedBankRows.length === 0"
              @click="commitBankRows"
            >
              تأیید و ذخیره {{ selectedBankRows.length }} مورد
            </UButton>
          </div>
        </div>

        <div v-if="bankPreview.statementAccount" class="text-xs text-slate-700">
          شماره حساب صورت‌حساب: <span class="font-mono font-semibold text-slate-800" dir="ltr">{{ bankPreview.statementAccount }}</span>
          <span v-if="bankPreview.dateRangeText"> • {{ bankPreview.dateRangeText }}</span>
        </div>

        <SharedEmptyState
          v-if="filteredBankRows.length === 0"
          icon="i-lucide-check-circle-2"
          title="همه واریزهای این فایل قبلاً ثبت شده‌اند"
          description="ردیف جدیدی برای تعیین تکلیف باقی نمانده است."
        />

        <div v-else class="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
          <table class="w-full text-right text-xs">
            <thead>
              <tr class="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th class="px-2 py-3"><UCheckbox v-model="allFilteredSelected" /></th>
                <th class="px-2 py-3">ردیف</th>
                <th class="px-2 py-3">زمان / مبلغ</th>
                <th class="px-2 py-3">نوع واریز</th>
                <th class="px-2 py-3">مبدأ (کارت / حساب / شبا)</th>
                <th class="px-2 py-3">مقصد (کارت / حساب)</th>
                <th class="px-2 py-3">کد رهگیری / واریز</th>
                <th class="px-2 py-3">انتساب به واحد</th>
                <th class="px-2 py-3">مالک / ساکن</th>
                <th class="px-2 py-3">توضیحات</th>
                <th class="px-2 py-3 text-center">درآمد؟</th>
                <th class="px-2 py-3">ذخیره کارت</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr
                v-for="r in filteredBankRows"
                :key="r.fingerprint"
                :class="r.status === 'ALREADY_SAVED' ? 'bg-slate-50 opacity-55' : (r.status === 'SHARED_MULTI_UNIT_CARD' ? 'bg-amber-50/50' : (r.status === 'MATCHED_BY_CARD' || r.status === 'MATCHED_BY_HISTORY' ? 'bg-teal-50/40' : ''))"
              >
                <td class="px-2 py-2.5">
                  <UCheckbox v-model="r.selected" :disabled="r.status === 'ALREADY_SAVED'" />
                </td>
                <td class="px-2 py-2.5 tabular-nums font-semibold">{{ r.rowNumber }}</td>
                <td class="px-2 py-2.5 whitespace-nowrap">
                  <div class="font-bold text-teal-800"><SharedMoneyDisplay :value="r.amount" /></div>
                  <div class="tabular-nums text-[10px] text-slate-700" dir="ltr">{{ r.transactionTimeText }}</div>
                </td>
                <td class="px-2 py-2.5">
                  <UBadge size="xs" :color="r.transferKind === 'CARD_TO_CARD' ? 'primary' : 'neutral'" variant="subtle">
                    {{ r.transferKindLabel }}
                  </UBadge>
                  <div v-if="r.isSharedGateway" class="mt-1 text-[10px] text-amber-700">درگاه مشترک</div>
                  <div v-if="r.matchedBy" class="mt-1 text-[10px] text-teal-700">{{ r.matchedBy }}</div>
                </td>
                <td class="px-2 py-2.5 font-mono text-[11px]" dir="ltr">
                  <div v-if="r.sourceCard" class="font-semibold text-slate-900">{{ formatCardNumber(r.sourceCard) }}</div>
                  <div v-if="r.sourceAccount" class="text-slate-700">حساب: {{ r.sourceAccount }}</div>
                  <div v-if="r.sourceIban" class="text-slate-700">{{ r.sourceIban }}</div>
                  <div v-if="r.senderName" class="mt-0.5 font-sans text-[10px] text-slate-700" dir="rtl">{{ r.senderName }}</div>
                </td>
                <td class="px-2 py-2.5 font-mono text-[11px]" dir="ltr">
                  <div v-if="r.destinationCard">{{ formatCardNumber(r.destinationCard) }}</div>
                  <div v-if="r.destinationAccount" class="text-slate-700">حساب: {{ r.destinationAccount }}</div>
                </td>
                <td class="px-2 py-2.5 font-mono text-[11px]" dir="ltr">
                  <div v-if="r.trackingCode" class="font-semibold text-slate-800">{{ r.trackingCode }}</div>
                  <div v-if="r.depositOrderNo" class="text-[10px] text-slate-700">واریز: {{ r.depositOrderNo }}</div>
                </td>
                <td class="px-2 py-2.5">
                  <div class="flex items-center gap-1 min-w-44">
                    <USelectMenu
                      :model-value="r.unitId || undefined"
                      :items="unitItems"
                      value-key="value"
                      label-key="label"
                      placeholder="جست‌وجوی واحد (مثلاً 1)..."
                      :search-input="{ placeholder: 'شماره واحد یا نام مالک...' }"
                      size="xs"
                      class="w-full"
                      :disabled="r.status === 'ALREADY_SAVED'"
                      @update:model-value="(val) => onUnitSelected(r, val)"
                    />
                    <UButton
                      v-if="r.sourceCard && r.unitId && r.status !== 'ALREADY_SAVED'"
                      size="xs"
                      color="neutral"
                      variant="ghost"
                      title="اعمال همین واحد برای تمام ردیف‌های دارای این کارت"
                      icon="i-lucide-copy-check"
                      @click="applyCardUnitToMatchingRows(r)"
                    />
                  </div>
                </td>
                <td class="px-2 py-2.5 min-w-28">
                  <USelect
                    v-model="r.partyType"
                    :items="roleItems"
                    size="xs"
                    :disabled="r.status === 'ALREADY_SAVED'"
                    class="w-full"
                  />
                </td>
                <td class="px-2 py-2.5 min-w-40">
                  <UInput
                    v-model="r.note"
                    size="xs"
                    placeholder="توضیحات..."
                    :disabled="r.status === 'ALREADY_SAVED'"
                    class="w-full"
                  />
                </td>
                <td class="px-2 py-2.5 text-center min-w-44">
                  <div v-if="r.status !== 'ALREADY_SAVED'" class="flex flex-col items-center gap-1.5">
                    <div class="flex items-center gap-2">
                      <UCheckbox
                        v-model="r.isMiscIncome"
                        label="کل درآمد"
                        title="ثبت کل مبلغ در بخش درآمدهای ساختمان"
                        @update:model-value="(val) => { if (val) { r.isSplit = false; r.selected = true } }"
                      />
                      <UButton
                        v-if="r.unitId"
                        size="xs"
                        :color="r.isSplit ? 'primary' : 'neutral'"
                        :variant="r.isSplit ? 'soft' : 'outline'"
                        @click="toggleBankSplit(r)"
                      >
                        تقسیم
                      </UButton>
                    </div>
                    <div v-if="r.isSplit" class="w-full space-y-1 rounded-lg border border-teal-200 bg-teal-50/50 p-1.5 text-right">
                      <SharedMoneyInput v-model="r.splitIncomeAmount" />
                      <UInput v-model="r.splitIncomeTitle" size="xs" placeholder="عنوان سهم درآمد..." class="w-full" />
                      <div class="text-[10px] text-teal-800">
                        سهم واحد: <SharedMoneyDisplay :value="bankRemainingUnitAmount(r)" />
                      </div>
                    </div>
                  </div>
                  <span v-else class="text-slate-300">—</span>
                </td>
                <td class="px-2 py-2.5 text-center">
                  <UCheckbox
                    v-if="r.sourceCard && r.status !== 'ALREADY_SAVED'"
                    v-model="r.saveCardToUnit"
                    title="ذخیره شماره کارت در کارت‌های بانکی واحد"
                  />
                  <span v-else class="text-slate-300">—</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        </template>

        <!-- بخش هزینه‌ها / برداشت‌ها -->
        <template v-else-if="bankSection === 'expenses' && expPreview">
          <UAlert v-if="expError" color="error" :title="expError" />
          <UAlert v-if="expSuccess" color="success" :title="expSuccess" />

          <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
            <UCheckbox v-model="expOnlyNew" label="فقط برداشت‌های جدید (ثبت‌نشده)" />
            <div class="flex flex-wrap items-center gap-3">
              <USelect
                v-model="targetAccountId"
                :items="accountItems"
                size="xs"
                placeholder="حساب پرداخت‌کننده"
                class="w-48"
              />
              <UButton
                color="warning"
                size="sm"
                icon="i-lucide-check"
                :loading="expSaving"
                :disabled="selectedExpRows.length === 0"
                @click="commitExpenseRows"
              >
                تأیید و ثبت {{ selectedExpRows.length }} هزینه
              </UButton>
            </div>
          </div>

          <SharedEmptyState
            v-if="filteredExpRows.length === 0"
            icon="i-lucide-check-circle-2"
            title="همه برداشت‌های این فایل قبلاً ثبت شده‌اند"
            description="برداشت جدیدی برای ثبت باقی نمانده است."
          />

          <div v-else class="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table class="w-full text-right text-xs">
              <thead>
                <tr class="border-b border-slate-200 bg-slate-50 text-slate-600">
                  <th class="px-2 py-3"><UCheckbox v-model="allFilteredExpSelected" /></th>
                  <th class="px-2 py-3">ردیف</th>
                  <th class="px-2 py-3">زمان / مبلغ</th>
                  <th class="px-2 py-3">عنوان هزینه</th>
                  <th class="px-2 py-3">دسته‌بندی</th>
                  <th class="px-2 py-3">دریافت‌کننده / کارت</th>
                  <th class="px-2 py-3">توضیح بانک</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                <tr
                  v-for="r in filteredExpRows"
                  :key="r.fingerprint"
                  :class="r.alreadySaved ? 'bg-slate-50 opacity-55' : ''"
                >
                  <td class="px-2 py-2.5">
                    <UCheckbox v-model="r.selected" :disabled="r.alreadySaved" />
                  </td>
                  <td class="px-2 py-2.5 tabular-nums font-semibold">{{ r.rowNumber }}</td>
                  <td class="px-2 py-2.5 whitespace-nowrap">
                    <div class="font-bold text-rose-700"><SharedMoneyDisplay :value="r.amount" /></div>
                    <div class="tabular-nums text-[10px] text-slate-700" dir="ltr">{{ r.transactionTimeText }}</div>
                  </td>
                  <td class="px-2 py-2.5 min-w-48">
                    <UInput v-model="r.title" size="xs" :disabled="r.alreadySaved" placeholder="عنوان هزینه..." />
                  </td>
                  <td class="px-2 py-2.5 min-w-40">
                    <USelect v-model="r.categoryId" :items="expCatItems" size="xs" :disabled="r.alreadySaved" class="w-full" />
                  </td>
                  <td class="px-2 py-2.5 min-w-40">
                    <div class="space-y-1">
                      <UInput v-model="r.counterpartyName" size="xs" placeholder="مثلاً آقای ..." :disabled="r.alreadySaved" class="w-full" />
                      <div v-if="r.matchedPayeeName" class="text-[10px] font-medium text-teal-700">
                        شناسایی‌شده: {{ r.matchedPayeeName }}
                      </div>
                      <UCheckbox
                        v-else-if="(r.destinationCard || r.destinationAccount) && !r.alreadySaved"
                        v-model="r.savePayeeCard"
                        label="ذخیره کارت هزینه"
                      />
                    </div>
                  </td>
                  <td class="px-2 py-2.5 max-w-64 truncate text-[11px] text-slate-700" :title="r.rawDescription">
                    {{ r.rawDescription }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </template>
    </div>

    <!-- تب ۲: پیش‌نمایش عمومی -->
    <div v-else class="space-y-4">
      <div class="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
        <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
        <div class="grid grid-cols-1 gap-4 md:grid-cols-3">
          <UFormField label="نوع داده">
            <USelect v-model="importType" :items="typeItems" class="w-full" />
          </UFormField>
          <UFormField label="انتخاب فایل Excel (.xlsx)">
            <input type="file" accept=".xlsx" class="block w-full text-xs text-slate-600" @change="onFileChange">
          </UFormField>
          <div class="flex items-end">
            <UButton color="primary" icon="i-lucide-eye" :loading="loading" @click="runPreview">
              بررسی و پیش‌نمایش
            </UButton>
          </div>
        </div>
      </div>

      <div v-if="preview" class="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <div class="flex items-center justify-between">
          <div class="text-sm font-bold">
            پیش‌نمایش فایل «{{ preview.fileName }}» ({{ preview.totalRows }} ردیف)
          </div>
          <UBadge v-if="preview.alreadyImported" color="warning" variant="subtle">
            این فایل قبلاً وارد شده است!
          </UBadge>
        </div>
        <div class="overflow-x-auto">
          <table class="w-full text-right text-xs">
            <thead>
              <tr class="border-b border-slate-200 bg-slate-50">
                <th class="px-3 py-2">#</th>
                <th v-for="h in preview.headers" :key="h" class="px-3 py-2">{{ h }}</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="r in preview.previewRows" :key="r.rowNumber">
                <td class="px-3 py-1.5 tabular-nums text-slate-700">{{ r.rowNumber }}</td>
                <td v-for="h in preview.headers" :key="h" class="px-3 py-1.5">{{ r.data[h] ?? '' }}</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>
    </div>
  </div>
</template>
