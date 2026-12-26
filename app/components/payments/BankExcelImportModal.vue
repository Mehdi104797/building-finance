<script setup>
import { RESPONSIBLE_PARTY_LABELS } from '#shared/constants/index.js'
import { formatCardNumber } from '#shared/utils/bank-card.js'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  units: { type: Array, default: () => [] },
  accounts: { type: Array, default: () => [] }
})

const emit = defineEmits(['update:modelValue', 'imported'])
const api = useApi()

const isOpen = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v)
})

const step = ref('upload') // upload | preview | done
const selectedFile = ref(null)
const loadingPreview = ref(false)
const saving = ref(false)
const errorMsg = ref('')
const infoMsg = ref('')

const preview = ref(null)
const rows = ref([])
const onlyRemaining = ref(true)
const kindFilter = ref('ALL')
const accountId = ref('')
const commitResult = ref(null)

const unitItems = computed(() =>
  props.units.map((u) => ({
    label: `واحد ${u.unitNumber}${u.ownerName ? ` — ${u.ownerName}` : ''}`,
    value: u.id
  }))
)
const accountItems = computed(() => props.accounts.map((a) => ({ label: a.title, value: a.id })))
const roleItems = Object.entries(RESPONSIBLE_PARTY_LABELS).map(([value, label]) => ({ value, label }))
const kindItems = [
  { label: 'همه انواع واریز', value: 'ALL' },
  { label: 'کارت به کارت', value: 'CARD_TO_CARD' },
  { label: 'انتقال از سپرده', value: 'ACCOUNT_TRANSFER' },
  { label: 'دستور پرداخت (شبا/پایا)', value: 'PAYMENT_ORDER' }
]

watch(() => props.accounts, (list) => {
  if (!accountId.value && list?.length) {
    const bankAcc = list.find((a) => a.type === 'BANK') || list[0]
    accountId.value = bankAcc.id
  }
}, { immediate: true })

function resetState() {
  step.value = 'upload'
  selectedFile.value = null
  loadingPreview.value = false
  saving.value = false
  errorMsg.value = ''
  infoMsg.value = ''
  preview.value = null
  rows.value = []
  onlyRemaining.value = true
  kindFilter.value = 'ALL'
  commitResult.value = null
}

watch(isOpen, (open) => {
  if (open && step.value === 'done') resetState()
})

function onFileChange(e) {
  errorMsg.value = ''
  selectedFile.value = e?.target?.files?.[0] || null
}

async function analyzeFile() {
  if (!selectedFile.value) {
    errorMsg.value = 'ابتدا فایل Excel صورت‌حساب بانک (.xlsx) را انتخاب کنید.'
    return
  }
  loadingPreview.value = true
  errorMsg.value = ''
  infoMsg.value = ''
  try {
    const fd = new FormData()
    fd.append('file', selectedFile.value)
    const res = await api.post('/api/imports/bank-statement/preview', fd)
    preview.value = res.data
    rows.value = (res.data.rows || []).map((r) => ({ ...r, note: '', isSplit: false, splitIncomeAmount: '', splitIncomeTitle: '' }))
    step.value = 'preview'
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    loadingPreview.value = false
  }
}

const filteredRows = computed(() =>
  rows.value.filter((r) => {
    if (onlyRemaining.value && r.status === 'ALREADY_SAVED') return false
    if (kindFilter.value !== 'ALL' && r.transferKind !== kindFilter.value) return false
    return true
  })
)

const selectedRows = computed(() =>
  rows.value.filter((r) => r.selected && r.status !== 'ALREADY_SAVED' && (r.unitId || r.isMiscIncome))
)

function onUnitSelect(row, unitId) {
  const cleanId = !unitId || unitId === 'NONE' ? '' : unitId
  row.unitId = cleanId
  row.selected = Boolean(cleanId || row.isMiscIncome)
}

function onIncomeToggle(row, val) {
  row.isMiscIncome = Boolean(val)
  if (row.isMiscIncome) {
    row.isSplit = false
    row.selected = true
  } else if (!row.unitId) {
    row.selected = false
  }
}

function toggleSplit(row) {
  row.isSplit = !row.isSplit
  if (row.isSplit) {
    row.isMiscIncome = false
    row.selected = true
  } else {
    row.splitIncomeAmount = ''
    row.splitIncomeTitle = ''
  }
}

function remainingUnitAmount(row) {
  const total = BigInt(row.amount || 0)
  const inc = row.splitIncomeAmount && /^\d+$/.test(String(row.splitIncomeAmount)) ? BigInt(row.splitIncomeAmount) : 0n
  const rem = total - inc
  return (rem > 0n ? rem : 0n).toString()
}

function applyCardUnitToMatchingRows(row) {
  if (!row.sourceCard || !row.unitId) return
  let applied = 0
  for (const other of rows.value) {
    if (
      other.fingerprint !== row.fingerprint &&
      other.status !== 'ALREADY_SAVED' &&
      other.sourceCard === row.sourceCard &&
      !other.unitId
    ) {
      other.unitId = row.unitId
      other.partyType = row.partyType
      other.saveCardToUnit = row.saveCardToUnit
      other.selected = true
      applied += 1
    }
  }
  if (applied > 0) {
    infoMsg.value = `این شماره کارت در ${applied} ردیف دیگر نیز برای همین واحد تنظیم شد.`
  }
}

async function confirmAndSave() {
  const chosen = selectedRows.value
  if (chosen.length === 0) {
    errorMsg.value = 'حداقل برای یک واریزی واحد انتخاب کنید یا آن را به‌عنوان درآمد علامت بزنید.'
    return
  }
  if (!accountId.value) {
    errorMsg.value = 'انتخاب حساب مقصد الزامی است.'
    return
  }
  saving.value = true
  errorMsg.value = ''
  infoMsg.value = ''
  try {
    const res = await api.post('/api/imports/bank-statement/commit', {
      accountId: accountId.value,
      createPayments: true,
      rows: chosen.map((r) => ({
        fingerprint: r.fingerprint,
        statementAccount: preview.value.statementAccount || null,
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
        unitId: r.unitId,
        partyType: r.partyType || 'RESIDENT',
        saveCardToUnit: Boolean(r.saveCardToUnit),
        isMiscIncome: Boolean(r.isMiscIncome),
        splitIncomeAmount: r.isSplit && r.splitIncomeAmount ? String(r.splitIncomeAmount) : null,
        splitIncomeTitle: r.isSplit ? (r.splitIncomeTitle || '') : '',
        note: r.note || ''
      }))
    })
    commitResult.value = res.data
    step.value = 'done'
    emit('imported', res.data)
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <UModal
    v-model:open="isOpen"
    :title="step === 'upload' ? 'ورود واریزی‌ها از اکسل صورت‌حساب بانک' : (step === 'preview' ? 'انتساب واریزی‌ها به واحدها و ثبت کارت' : 'نتیجه ثبت واریزی‌ها و کارت‌ها')"
    :ui="{ content: step === 'preview' ? 'sm:max-w-6xl' : 'sm:max-w-xl' }"
  >
    <template #body>
      <!-- مرحله ۱: آپلود -->
      <div v-if="step === 'upload'" class="space-y-4">
        <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
        <div class="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <UIcon name="i-lucide-hand-coins" class="mx-auto h-10 w-10 text-teal-700" />
          <p class="mt-2 text-sm font-semibold text-slate-800">فایل Excel صورت‌حساب بانکی (.xlsx) را انتخاب کنید</p>
          <p class="mt-1 text-xs text-slate-700">
            فقط ردیف‌های با نوع «واریز» استخراج می‌شوند. با تعیین واحد، هم <strong>واریزی در دفتر مالی (با تخصیص FIFO)</strong> و هم <strong>شماره کارت ۱۶ رقمی</strong> برای آن واحد ذخیره می‌شوند.
          </p>
          <input
            type="file"
            accept=".xlsx"
            class="mx-auto mt-4 block text-xs text-slate-600"
            @change="onFileChange"
          >
          <p v-if="selectedFile" class="mt-2 text-xs font-medium text-teal-700">
            فایل انتخاب‌شده: {{ selectedFile.name }}
          </p>
        </div>
        <p class="text-xs text-slate-700">
          کارت‌هایی که قبلاً ثبت شده باشند به صورت خودکار تشخیص داده می‌شوند و واریزی‌های قبلاً ثبت‌شده در آپلودهای بعدی مخفی می‌گردند.
        </p>
      </div>

      <!-- مرحله ۲: پیش‌نمایش و انتساب -->
      <div v-else-if="step === 'preview' && preview" class="space-y-4">
        <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
        <UAlert v-if="infoMsg" color="info" variant="subtle" :title="infoMsg" />

        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
            <div class="text-[11px] text-slate-700">کل واریزها</div>
            <div class="mt-1 text-lg font-bold tabular-nums">{{ preview.summary.totalDeposits }}</div>
          </div>
          <div class="rounded-xl border border-teal-200 bg-teal-50 p-3 text-center">
            <div class="text-[11px] text-teal-700">شناسایی‌شده خودکار</div>
            <div class="mt-1 text-lg font-bold tabular-nums text-teal-800">{{ preview.summary.autoMatchedCount }}</div>
          </div>
          <div class="rounded-xl border border-amber-200 bg-amber-50 p-3 text-center">
            <div class="text-[11px] text-amber-700">نیاز به تعیین واحد</div>
            <div class="mt-1 text-lg font-bold tabular-nums text-amber-800">{{ preview.summary.remainingCount }}</div>
          </div>
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
            <div class="text-[11px] text-slate-700">ثبت‌شده قبلی (مخفی)</div>
            <div class="mt-1 text-lg font-bold tabular-nums text-slate-700">{{ preview.summary.alreadySavedCount }}</div>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
          <div class="flex flex-wrap items-center gap-3">
            <UCheckbox v-model="onlyRemaining" label="فقط واریزی‌های جدید (ثبت‌نشده)" />
            <USelect v-model="kindFilter" :items="kindItems" size="xs" class="w-48" />
          </div>
          <div class="flex items-center gap-2">
            <span class="font-medium text-slate-600">حساب مقصد:</span>
            <USelect v-model="accountId" :items="accountItems" size="xs" placeholder="انتخاب حساب" class="w-52" />
          </div>
        </div>

        <SharedEmptyState
          v-if="filteredRows.length === 0"
          icon="i-lucide-check-circle-2"
          title="همه واریزی‌های این فایل قبلاً ثبت شده‌اند"
          description="واریزی جدیدی برای ثبت باقی نمانده است."
        />

        <div v-else class="max-h-96 overflow-auto rounded-xl border border-slate-200">
          <table class="w-full text-right text-xs">
            <thead class="sticky top-0 bg-slate-100 text-slate-600">
              <tr>
                <th class="px-2 py-2.5">ثبت</th>
                <th class="px-2 py-2.5">ردیف / تاریخ / مبلغ</th>
                <th class="px-2 py-2.5">کارت / شبا مبدأ</th>
                <th class="px-2 py-2.5">کد رهگیری</th>
                <th class="px-2 py-2.5">انتساب به واحد (قابل جست‌وجو)</th>
                <th class="px-2 py-2.5">مالک / ساکن</th>
                <th class="px-2 py-2.5">توضیحات</th>
                <th class="px-2 py-2.5 text-center">درآمد؟</th>
                <th class="px-2 py-2.5 text-center">ثبت کارت</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 bg-white">
              <tr
                v-for="r in filteredRows"
                :key="r.fingerprint"
                :class="r.status === 'ALREADY_SAVED' ? 'bg-slate-50 opacity-55' : (r.status === 'MATCHED_BY_CARD' || r.status === 'MATCHED_BY_HISTORY' ? 'bg-teal-50/40' : '')"
              >
                <td class="px-2 py-2 align-top">
                  <UCheckbox v-model="r.selected" :disabled="r.status === 'ALREADY_SAVED' || (!r.unitId && !r.isMiscIncome)" />
                </td>
                <td class="px-2 py-2 whitespace-nowrap align-top">
                  <div class="font-bold text-teal-800"><SharedMoneyDisplay :value="r.amount" /></div>
                  <div class="font-mono text-[10px] text-slate-600" dir="ltr">{{ r.transactionTimeText }}</div>
                  <div class="text-[10px] text-slate-600">ردیف {{ r.rowNumber }}</div>
                </td>
                <td class="px-2 py-2 align-top min-w-44">
                  <UBadge size="xs" :color="r.transferKind === 'CARD_TO_CARD' ? 'primary' : 'neutral'" variant="subtle">
                    {{ r.transferKindLabel }}
                  </UBadge>
                  <div v-if="r.sourceCard" class="mt-1 font-mono text-[11px] font-semibold text-slate-900" dir="ltr">
                    {{ formatCardNumber(r.sourceCard) }}
                  </div>
                  <div v-if="r.sourceAccount" class="mt-1 font-mono text-[10px] text-slate-700" dir="ltr">
                    حساب: {{ r.sourceAccount }}
                  </div>
                  <div v-if="r.sourceIban" class="mt-1 font-mono text-[10px] text-slate-700" dir="ltr">
                    {{ r.sourceIban }}
                  </div>
                  <div v-if="r.matchedBy" class="mt-0.5 text-[10px] text-teal-700">{{ r.matchedBy }}</div>
                  <div v-if="r.isSharedGateway" class="mt-0.5 text-[10px] text-amber-700">درگاه مشترک</div>
                </td>
                <td class="px-2 py-2 font-mono text-[11px] align-top" dir="ltr">
                  <div v-if="r.trackingCode" class="font-semibold text-slate-800">{{ r.trackingCode }}</div>
                  <div v-if="r.depositOrderNo" class="text-[10px] text-slate-700">واریز: {{ r.depositOrderNo }}</div>
                </td>
                <td class="px-2 py-2 align-top min-w-44">
                  <div class="flex items-center gap-1">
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
                      @update:model-value="(val) => onUnitSelect(r, val)"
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
                <td class="px-2 py-2 align-top min-w-28">
                  <USelect
                    v-model="r.partyType"
                    :items="roleItems"
                    size="xs"
                    :disabled="r.status === 'ALREADY_SAVED'"
                    class="w-full"
                  />
                </td>
                <td class="px-2 py-2 align-top min-w-40">
                  <UInput
                    v-model="r.note"
                    size="xs"
                    placeholder="توضیحات..."
                    :disabled="r.status === 'ALREADY_SAVED'"
                    class="w-full"
                  />
                </td>
                <td class="px-2 py-2 text-center align-top min-w-44">
                  <div v-if="r.status !== 'ALREADY_SAVED'" class="flex flex-col items-center gap-1.5">
                    <div class="flex items-center gap-2">
                      <UCheckbox
                        :model-value="Boolean(r.isMiscIncome)"
                        label="کل درآمد"
                        title="ثبت کل مبلغ در بخش درآمدها"
                        @update:model-value="(val) => onIncomeToggle(r, val)"
                      />
                      <UButton
                        v-if="r.unitId"
                        size="xs"
                        :color="r.isSplit ? 'primary' : 'neutral'"
                        :variant="r.isSplit ? 'soft' : 'outline'"
                        @click="toggleSplit(r)"
                      >
                        تقسیم
                      </UButton>
                    </div>
                    <div v-if="r.isSplit" class="w-full space-y-1 rounded-lg border border-teal-200 bg-teal-50/50 p-1.5 text-right">
                      <SharedMoneyInput v-model="r.splitIncomeAmount" />
                      <UInput v-model="r.splitIncomeTitle" size="xs" placeholder="عنوان سهم درآمد..." class="w-full" />
                      <div class="text-[10px] text-teal-800">
                        سهم واحد: <SharedMoneyDisplay :value="remainingUnitAmount(r)" />
                      </div>
                    </div>
                  </div>
                  <span v-else class="text-slate-300">—</span>
                </td>
                <td class="px-2 py-2 text-center align-top">
                  <UCheckbox
                    v-if="r.sourceCard && r.status !== 'ALREADY_SAVED'"
                    v-model="r.saveCardToUnit"
                    title="ذخیره کارت بانکی برای این واحد"
                  />
                  <span v-else class="text-slate-300">—</span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- مرحله ۳: نتیجه -->
      <div v-else-if="step === 'done' && commitResult" class="space-y-4 text-center">
        <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-teal-100 text-teal-700">
          <UIcon name="i-lucide-check-circle-2" class="h-7 w-7" />
        </div>
        <h3 class="text-base font-bold text-slate-900">واریزی‌ها و کارت‌های بانکی با موفقیت ثبت شدند</h3>
        <div class="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
          <div class="rounded-xl bg-teal-50 p-3">
            <div class="text-teal-700">واریزی واحد ثبت‌شده</div>
            <div class="mt-1 text-lg font-bold text-teal-900">{{ commitResult.paymentsCreated }}</div>
          </div>
          <div class="rounded-xl bg-emerald-50 p-3">
            <div class="text-emerald-700">درآمد ثبت‌شده</div>
            <div class="mt-1 text-lg font-bold text-emerald-900">{{ commitResult.incomesCreated || 0 }}</div>
          </div>
          <div class="rounded-xl bg-teal-50 p-3">
            <div class="text-teal-700">کارت جدید ذخیره‌شده</div>
            <div class="mt-1 text-lg font-bold text-teal-900">{{ commitResult.cardsAdded }}</div>
          </div>
          <div class="rounded-xl bg-slate-50 p-3">
            <div class="text-slate-600">تکراری ردشده</div>
            <div class="mt-1 text-lg font-bold text-slate-900">{{ commitResult.skippedCount }}</div>
          </div>
        </div>
      </div>
    </template>

    <template #footer>
      <div class="flex w-full items-center justify-between gap-2">
        <div>
          <UButton v-if="step === 'preview'" color="neutral" variant="ghost" @click="resetState">
            انتخاب فایل دیگر
          </UButton>
        </div>
        <div class="flex gap-2">
          <UButton color="neutral" variant="outline" @click="isOpen = false">
            {{ step === 'done' ? 'بستن' : 'انصراف' }}
          </UButton>
          <UButton
            v-if="step === 'upload'"
            color="primary"
            icon="i-lucide-scan-search"
            :loading="loadingPreview"
            @click="analyzeFile"
          >
            استخراج واریزها
          </UButton>
          <UButton
            v-else-if="step === 'preview'"
            color="primary"
            icon="i-lucide-check"
            :loading="saving"
            :disabled="selectedRows.length === 0"
            @click="confirmAndSave"
          >
            تأیید و ثبت {{ selectedRows.length }} واریزی
          </UButton>
        </div>
      </div>
    </template>
  </UModal>
</template>
