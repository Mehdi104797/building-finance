<script setup>
import { formatCardNumber } from '#shared/utils/bank-card.js'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  categories: { type: Array, default: () => [] },
  accounts: { type: Array, default: () => [] }
})

const emit = defineEmits(['update:modelValue', 'imported', 'categories-updated'])
const api = useApi()

const isOpen = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v)
})

const step = ref('upload') // upload | preview | done
const categoryManagerOpen = ref(false)
const selectedFile = ref(null)
const loadingPreview = ref(false)
const saving = ref(false)
const errorMsg = ref('')

const preview = ref(null)
const rows = ref([])
const onlyNew = ref(true)
const accountId = ref('')
const commitResult = ref(null)

const catItems = computed(() => props.categories.map((c) => ({ label: c.name, value: c.id })))
const accountItems = computed(() => props.accounts.map((a) => ({ label: a.title, value: a.id })))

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
  preview.value = null
  rows.value = []
  onlyNew.value = true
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
  try {
    const fd = new FormData()
    fd.append('file', selectedFile.value)
    const res = await api.post('/api/expenses/import/preview', fd)
    preview.value = res.data
    rows.value = (res.data.rows || []).map((r) => ({ ...r }))
    step.value = 'preview'
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    loadingPreview.value = false
  }
}

const filteredRows = computed(() =>
  rows.value.filter((r) => !(onlyNew.value && r.alreadySaved))
)

const selectedRows = computed(() =>
  rows.value.filter((r) => r.selected && !r.alreadySaved)
)

const allFilteredSelected = computed({
  get: () => {
    const selectable = filteredRows.value.filter((r) => !r.alreadySaved)
    return selectable.length > 0 && selectable.every((r) => r.selected)
  },
  set: (val) => {
    for (const r of filteredRows.value) {
      if (!r.alreadySaved) r.selected = val
    }
  }
})

async function confirmAndSave() {
  const chosen = selectedRows.value
  if (chosen.length === 0) {
    errorMsg.value = 'حداقل یک برداشت را برای ثبت به عنوان هزینه انتخاب کنید.'
    return
  }
  if (!accountId.value) {
    errorMsg.value = 'انتخاب حساب پرداخت‌کننده الزامی است.'
    return
  }
  const missingTitle = chosen.find((r) => !r.title || r.title.trim().length < 2)
  if (missingTitle) {
    errorMsg.value = `لطفاً عنوان هزینه را برای ردیف ${missingTitle.rowNumber} تکمیل کنید.`
    return
  }

  saving.value = true
  errorMsg.value = ''
  try {
    const res = await api.post('/api/expenses/import/commit', {
      accountId: accountId.value,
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
    :title="step === 'upload' ? 'ورود هزینه‌ها (برداشت‌ها) از اکسل صورت‌حساب' : (step === 'preview' ? 'تکمیل و تأیید هزینه‌های استخراج‌شده' : 'نتیجه ثبت هزینه‌ها')"
    :ui="{ content: step === 'preview' ? 'sm:max-w-6xl' : 'sm:max-w-xl' }"
  >
    <template #body>
      <!-- مرحله ۱: آپلود -->
      <div v-if="step === 'upload'" class="space-y-4">
        <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
        <div class="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <UIcon name="i-lucide-wallet" class="mx-auto h-10 w-10 text-teal-700" />
          <p class="mt-2 text-sm font-semibold text-slate-800">فایل Excel صورت‌حساب بانکی (.xlsx) را انتخاب کنید</p>
          <p class="mt-1 text-xs text-slate-700">
            فقط ردیف‌های با نوع «برداشت» استخراج می‌شوند (قبض برق، کارمزد همراه بانک، کارت به کارت و خرید اینترنتی به صورت خودکار تشخیص داده می‌شوند).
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
          برداشت‌هایی که قبلاً ثبت شده باشند در آپلودهای بعدی به صورت خودکار تشخیص داده شده و مخفی می‌شوند.
        </p>
      </div>

      <!-- مرحله ۲: جدول تکمیل اطلاعات هزینه -->
      <div v-else-if="step === 'preview' && preview" class="space-y-4">
        <UAlert v-if="errorMsg" color="error" :title="errorMsg" />

        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
            <div class="text-[11px] text-slate-700">کل برداشت‌ها</div>
            <div class="mt-1 text-lg font-bold tabular-nums">{{ preview.summary.totalWithdrawals }}</div>
          </div>
          <div class="rounded-xl border border-teal-200 bg-teal-50 p-3 text-center">
            <div class="text-[11px] text-teal-700">جدید (آماده ثبت)</div>
            <div class="mt-1 text-lg font-bold tabular-nums text-teal-800">{{ preview.summary.newWithdrawalsCount }}</div>
          </div>
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
            <div class="text-[11px] text-slate-700">قبلاً ثبت‌شده (مخفی)</div>
            <div class="mt-1 text-lg font-bold tabular-nums text-slate-700">{{ preview.summary.alreadySavedCount }}</div>
          </div>
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
            <div class="text-[11px] text-slate-700">واریزهای نادیده‌گرفته‌شده</div>
            <div class="mt-1 text-lg font-bold tabular-nums text-slate-600">{{ preview.depositsSkipped }}</div>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
          <div class="flex flex-wrap items-center gap-3">
            <UCheckbox v-model="onlyNew" label="فقط برداشت‌های جدید (ثبت‌نشده)" />
            <UButton size="xs" color="neutral" variant="outline" icon="i-lucide-tags" @click="categoryManagerOpen = true">
              مدیریت دسته‌بندی‌ها
            </UButton>
          </div>
          <div class="flex items-center gap-2">
            <span class="font-medium text-slate-600">حساب پرداخت‌کننده:</span>
            <USelect v-model="accountId" :items="accountItems" size="xs" placeholder="انتخاب حساب" class="w-52" />
          </div>
        </div>

        <SharedEmptyState
          v-if="filteredRows.length === 0"
          icon="i-lucide-check-circle-2"
          title="برداشت جدیدی باقی نمانده است"
          description="تمام برداشت‌های این فایل قبلاً به عنوان هزینه ثبت شده‌اند."
        />

        <div v-else class="max-h-96 overflow-auto rounded-xl border border-slate-200">
          <table class="w-full text-right text-xs">
            <thead class="sticky top-0 bg-slate-100 text-slate-600">
              <tr>
                <th class="px-2 py-2.5"><UCheckbox v-model="allFilteredSelected" /></th>
                <th class="px-2 py-2.5">ردیف / تاریخ / مبلغ</th>
                <th class="px-2 py-2.5">جزئیات بانکی</th>
                <th class="px-2 py-2.5">عنوان هزینه *</th>
                <th class="px-2 py-2.5">دسته‌بندی *</th>
                <th class="px-2 py-2.5">دریافت‌کننده وجه</th>
                <th class="px-2 py-2.5">توضیح تکمیلی</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 bg-white">
              <tr
                v-for="r in filteredRows"
                :key="r.fingerprint"
                :class="r.alreadySaved ? 'bg-slate-50 opacity-60' : ''"
              >
                <td class="px-2 py-2 align-top">
                  <UCheckbox v-model="r.selected" :disabled="r.alreadySaved" />
                </td>
                <td class="px-2 py-2 whitespace-nowrap align-top">
                  <div class="font-bold text-rose-600"><SharedMoneyDisplay :value="r.amount" /></div>
                  <div class="font-mono text-[10px] text-slate-600" dir="ltr">{{ r.transactionTimeText }}</div>
                  <div class="text-[10px] text-slate-600">ردیف {{ r.rowNumber }}</div>
                </td>
                <td class="px-2 py-2 align-top min-w-44">
                  <UBadge size="xs" color="neutral" variant="subtle">{{ r.transferKindLabel }}</UBadge>
                  <div v-if="r.destinationCard" class="mt-1 font-mono text-[10px] text-slate-700" dir="ltr">
                    مقصد: {{ formatCardNumber(r.destinationCard) }}
                  </div>
                  <div v-if="r.trackingCode" class="font-mono text-[10px] text-slate-700" dir="ltr">
                    پیگیری: {{ r.trackingCode }}
                  </div>
                  <div v-if="r.billId" class="font-mono text-[10px] text-slate-700" dir="ltr">
                    قبض: {{ r.billId }}
                  </div>
                </td>
                <td class="px-2 py-2 align-top min-w-48">
                  <UInput v-model="r.title" size="xs" placeholder="عنوان هزینه..." :disabled="r.alreadySaved" class="w-full" />
                </td>
                <td class="px-2 py-2 align-top min-w-40">
                  <USelect v-model="r.categoryId" :items="catItems" size="xs" :disabled="r.alreadySaved" class="w-full" />
                </td>
                <td class="px-2 py-2 align-top min-w-36">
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
                <td class="px-2 py-2 align-top min-w-36">
                  <UInput v-model="r.note" size="xs" placeholder="اختیاری" :disabled="r.alreadySaved" class="w-full" />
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
        <h3 class="text-base font-bold text-slate-900">هزینه‌ها با موفقیت در دفتر مالی ثبت شدند</h3>
        <div class="grid grid-cols-2 gap-3 text-xs">
          <div class="rounded-xl bg-teal-50 p-3">
            <div class="text-teal-700">هزینه جدید ثبت‌شده</div>
            <div class="mt-1 text-lg font-bold text-teal-900">{{ commitResult.createdCount }}</div>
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
            استخراج برداشت‌ها
          </UButton>
          <UButton
            v-else-if="step === 'preview'"
            color="primary"
            icon="i-lucide-check"
            :loading="saving"
            :disabled="selectedRows.length === 0"
            @click="confirmAndSave"
          >
            تأیید و ثبت {{ selectedRows.length }} هزینه
          </UButton>
        </div>
      </div>
    </template>
  </UModal>

  <ExpensesCategoryManagerModal
    v-model="categoryManagerOpen"
    type="EXPENSE"
    :categories="categories"
    @updated="emit('categories-updated')"
  />
</template>
