<script setup>
import { PAYMENT_METHOD_LABELS, TRANSACTION_STATUS_LABELS } from '#shared/constants/index.js'
import { formatJalali, toJalaliParts } from '#shared/utils/jalali.js'

const api = useApi()
const route = useRoute()

const statusFilter = ref('ALL')
const selectedPeriodIds = ref([])
const { data: txRes, pending, refresh } = await useFetch('/api/transactions', {
  query: computed(() => ({
    type: 'EXPENSE',
    status: statusFilter.value !== 'ALL' ? statusFilter.value : undefined,
    fiscalPeriodIds: selectedPeriodIds.value.length > 0 ? selectedPeriodIds.value.join(',') : undefined,
    pageSize: 100
  }))
})
const { data: catsRes, refresh: refreshCategories } = await useFetch('/api/categories', { query: { type: 'EXPENSE' } })
const { data: accountsRes } = await useFetch('/api/accounts')
const { data: periodsRes } = await useFetch('/api/periods')
const { data: unitsRes } = await useFetch('/api/units', { query: { pageSize: 200 } })
const { data: buildingRes } = await useFetch('/api/building')

const expenses = computed(() => txRes.value?.data || [])
const catItems = computed(() => (catsRes.value?.data || []).map((c) => ({ label: c.name, value: c.id })))
const accountItems = computed(() => (accountsRes.value?.data || []).map((a) => ({ label: a.title, value: a.id })))
const methodItems = Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => ({ value, label }))
const statusItems = [
  { label: 'پرداخت‌شده', value: 'POSTED' },
  { label: 'پرداخت‌نشده', value: 'UNPAID' },
  { label: 'پیش‌نویس', value: 'DRAFT' }
]

const modalOpen = ref(route.query.action === 'new')
const excelModalOpen = ref(false)
const categoryModalOpen = ref(false)
const externalReceiptModal = ref(false)
const externalReceiptTarget = ref(null)
const externalReceiptFile = ref(null)
const uploadingExternal = ref(false)
const internalReceiptModal = ref(false)
const internalReceiptPrefill = ref(null)
const payModal = ref(false)
const payingTarget = ref(null)
const saving = ref(false)
const issuingId = ref(null)
const errorMsg = ref('')

const form = reactive({
  title: '',
  categoryId: '',
  amount: '',
  occurredAt: '',
  paidAt: '',
  status: 'POSTED',
  accountId: '',
  counterpartyName: '',
  paymentMethod: 'BANK_TRANSFER',
  trackingNumber: '',
  description: '',
  autoIssueReceipt: false
})

const payForm = reactive({
  accountId: '',
  paidAt: '',
  paymentMethod: 'BANK_TRANSFER',
  trackingNumber: ''
})

async function submitExpense() {
  saving.value = true
  errorMsg.value = ''
  try {
    const res = await api.post('/api/expenses', {
      title: form.title,
      categoryId: form.categoryId,
      amount: form.amount,
      occurredAt: form.occurredAt,
      paidAt: form.status === 'POSTED' ? (form.paidAt || form.occurredAt) : null,
      status: form.status,
      accountId: form.status === 'POSTED' ? form.accountId : null,
      counterpartyName: form.counterpartyName || null,
      paymentMethod: form.paymentMethod || null,
      trackingNumber: form.trackingNumber || null,
      description: form.description || null
    })

    if (form.autoIssueReceipt && res.data?.id) {
      await api.post('/api/receipts/internal', { transactionId: res.data.id })
    }

    modalOpen.value = false
    form.title = ''
    form.amount = ''
    form.counterpartyName = ''
    form.trackingNumber = ''
    form.description = ''
    form.autoIssueReceipt = false
    await refresh()
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    saving.value = false
  }
}

async function submitPayNow() {
  if (!payingTarget.value) return
  saving.value = true
  errorMsg.value = ''
  try {
    await api.post(`/api/expenses/${payingTarget.value.id}/pay`, payForm)
    payModal.value = false
    await refresh()
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    saving.value = false
  }
}

function issueReceipt(exp) {
  internalReceiptPrefill.value = {
    transactionId: exp.id,
    templateType: 'EXPENSE_MINUTES',
    payerName: buildingRes.value?.data?.name || 'ساختمان',
    receiverName: exp.counterpartyName || exp.person?.fullName || '',
    amount: exp.amount,
    subject: exp.title,
    unitId: exp.unitId || 'NONE',
    paymentMethod: exp.paymentMethod || 'BANK_TRANSFER',
    trackingNumber: exp.trackingNumber || '',
    rawDate: exp.paidAt || exp.occurredAt,
    description: exp.description || ''
  }
  internalReceiptModal.value = true
}

const externalReceiptForm = reactive({
  payerName: '',
  receiverName: '',
  subject: '',
  amount: '',
  issuedAt: '',
  trackingNumber: '',
  description: ''
})

function openExternalReceiptModal(exp) {
  externalReceiptTarget.value = exp
  externalReceiptFile.value = null
  errorMsg.value = ''
  const j = toJalaliParts(exp.paidAt || exp.occurredAt)
  const dateStr = j ? `${j.jy}/${String(j.jm).padStart(2, '0')}/${String(j.jd).padStart(2, '0')}` : ''
  Object.assign(externalReceiptForm, {
    payerName: 'ساختمان',
    receiverName: exp.counterpartyName || exp.person?.fullName || '',
    subject: exp.title || '',
    amount: String(exp.amount || ''),
    issuedAt: dateStr,
    trackingNumber: exp.trackingNumber || '',
    description: ''
  })
  externalReceiptModal.value = true
}

function onExternalFileChange(e) {
  externalReceiptFile.value = e?.target?.files?.[0] || null
}

async function submitExternalReceipt() {
  if (!externalReceiptTarget.value) return
  if (!externalReceiptFile.value) {
    errorMsg.value = 'انتخاب فایل تصویر (JPG/PNG) یا PDF الزامی است.'
    return
  }
  uploadingExternal.value = true
  errorMsg.value = ''
  try {
    const fd = new FormData()
    fd.append('file', externalReceiptFile.value)
    fd.append('transactionId', externalReceiptTarget.value.id)
    fd.append('payerName', externalReceiptForm.payerName || 'ساختمان')
    fd.append('receiverName', externalReceiptForm.receiverName || '')
    fd.append('subject', externalReceiptForm.subject || externalReceiptTarget.value.title)
    fd.append('amount', String(externalReceiptForm.amount || externalReceiptTarget.value.amount))
    fd.append('issuedAt', externalReceiptForm.issuedAt)
    if (externalReceiptTarget.value.paymentMethod) {
      fd.append('paymentMethod', externalReceiptTarget.value.paymentMethod)
    }
    if (externalReceiptForm.trackingNumber) {
      fd.append('trackingNumber', externalReceiptForm.trackingNumber)
    }
    if (externalReceiptForm.description) {
      fd.append('description', externalReceiptForm.description)
    }
    await api.post('/api/receipts/external', fd)
    externalReceiptModal.value = false
    externalReceiptFile.value = null
    await refresh()
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    uploadingExternal.value = false
  }
}
</script>

<template>
  <div class="space-y-5">
    <SharedPageHeader title="هزینه‌های ساختمان" description="ثبت هزینه با تفکیک تاریخ وقوع و پرداخت و امکان صدور رسید داخلی برای هزینه بدون فاکتور">
      <template #actions>
        <UButton color="neutral" variant="outline" icon="i-lucide-file-spreadsheet" @click="excelModalOpen = true">
          افزودن از اکسل صورت‌حساب
        </UButton>
        <UButton color="primary" icon="i-lucide-plus" @click="errorMsg = ''; modalOpen = true">
          ثبت هزینه جدید
        </UButton>
      </template>
    </SharedPageHeader>

    <div class="flex flex-wrap items-center gap-3">
      <SharedPeriodMultiFilter v-model="selectedPeriodIds" :periods="periodsRes?.data || []" />
      <USelect v-model="statusFilter" :items="[{ label: 'همه وضعیت‌ها', value: 'ALL' }, ...statusItems]" class="w-48" />
      <UButton icon="i-lucide-tags" color="neutral" variant="outline" size="sm" @click="categoryModalOpen = true">
        مدیریت دسته‌بندی‌ها
      </UButton>
      <UButton icon="i-lucide-refresh-cw" color="neutral" variant="outline" size="sm" :loading="pending" @click="refresh" />
    </div>

    <SharedEmptyState v-if="!pending && expenses.length === 0" icon="i-lucide-wallet" title="هزینه‌ای ثبت نشده است" />

    <div v-else class="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <table class="w-full text-right text-sm">
        <thead>
          <tr class="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
            <th class="px-4 py-3">شماره</th>
            <th class="px-4 py-3">عنوان</th>
            <th class="px-4 py-3">دسته‌بندی</th>
            <th class="px-4 py-3">دریافت‌کننده</th>
            <th class="px-4 py-3">تاریخ وقوع</th>
            <th class="px-4 py-3">تاریخ پرداخت</th>
            <th class="px-4 py-3">مبلغ</th>
            <th class="px-4 py-3">وضعیت</th>
            <th class="px-4 py-3">عملیات</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="e in expenses" :key="e.id" class="hover:bg-slate-50">
            <td class="px-4 py-2.5 text-xs tabular-nums text-slate-700">{{ e.transactionNumber }}</td>
            <td class="px-4 py-2.5 font-medium">{{ e.title }}</td>
            <td class="px-4 py-2.5 text-xs">{{ e.category?.name || '—' }}</td>
            <td class="px-4 py-2.5 text-xs">{{ e.counterpartyName || e.person?.fullName || '—' }}</td>
            <td class="px-4 py-2.5 text-xs tabular-nums whitespace-nowrap">
              {{ formatJalali(e.occurredAt) }}
            </td>
            <td class="px-4 py-2.5 text-xs tabular-nums whitespace-nowrap">
              {{ e.paidAt ? formatJalali(e.paidAt) : '—' }}
            </td>
            <td class="px-4 py-2.5 font-semibold text-rose-600"><SharedMoneyDisplay :value="e.amount" /></td>
            <td class="px-4 py-2.5">
              <UBadge size="xs" :color="e.status === 'POSTED' ? 'success' : (e.status === 'UNPAID' ? 'warning' : 'neutral')" variant="subtle">
                {{ TRANSACTION_STATUS_LABELS[e.status] }}
              </UBadge>
            </td>
            <td class="px-4 py-2.5">
              <div class="flex flex-wrap items-center gap-1.5">
                <UButton
                  v-if="e.status === 'UNPAID' || e.status === 'DRAFT'"
                  size="xs"
                  color="primary"
                  variant="outline"
                  @click="payingTarget = e; errorMsg = ''; payModal = true"
                >
                  پرداخت
                </UButton>
                <UButton
                  v-if="!e.receipts?.length"
                  size="xs"
                  color="neutral"
                  variant="outline"
                  icon="i-lucide-file-plus"
                  :loading="issuingId === e.id"
                  @click="issueReceipt(e)"
                >
                  رسید داخلی
                </UButton>
                <UButton
                  v-if="!e.receipts?.length"
                  size="xs"
                  color="neutral"
                  variant="outline"
                  icon="i-lucide-upload"
                  @click="openExternalReceiptModal(e)"
                >
                  رسید خارجی
                </UButton>
                <template v-else>
                  <NuxtLink
                    :to="`/receipts?search=${encodeURIComponent(e.receipts[0].receiptNumber)}`"
                    class="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:underline"
                  >
                    <UIcon name="i-lucide-file-check-2" class="h-3.5 w-3.5" />
                    <span>{{ e.receipts[0].receiptNumber }}</span>
                  </NuxtLink>
                </template>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <UModal v-model:open="modalOpen" title="ثبت هزینه ساختمان">
      <template #body>
        <div class="space-y-3">
          <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
          <UFormField label="عنوان هزینه" required>
            <UInput v-model="form.title" placeholder="مثلاً قبض برق مشاعات آذر" class="w-full" />
          </UFormField>
          <div class="grid grid-cols-2 gap-3">
            <UFormField label="دسته‌بندی" required>
              <USelect v-model="form.categoryId" :items="catItems" class="w-full" />
            </UFormField>
            <UFormField label="وضعیت پرداخت">
              <USelect v-model="form.status" :items="statusItems" class="w-full" />
            </UFormField>
          </div>
          <UFormField label="مبلغ" required>
            <SharedMoneyInput v-model="form.amount" />
          </UFormField>
          <UFormField label="تاریخ وقوع هزینه" required>
            <SharedJalaliDateInput v-model="form.occurredAt" />
          </UFormField>
          <template v-if="form.status === 'POSTED'">
            <UFormField label="تاریخ پرداخت واقعی" required>
              <SharedJalaliDateInput v-model="form.paidAt" />
            </UFormField>
            <div class="grid grid-cols-2 gap-3">
              <UFormField label="حساب پرداخت‌کننده" required>
                <USelect v-model="form.accountId" :items="accountItems" class="w-full" />
              </UFormField>
              <UFormField label="روش پرداخت">
                <USelect v-model="form.paymentMethod" :items="methodItems" class="w-full" />
              </UFormField>
            </div>
          </template>
          <UFormField label="دریافت‌کننده وجه">
            <UInput v-model="form.counterpartyName" class="w-full" />
          </UFormField>
          <UFormField label="شماره پیگیری">
            <UInput v-model="form.trackingNumber" dir="ltr" class="w-full" />
          </UFormField>
          <UCheckbox v-model="form.autoIssueReceipt" label="تولید خودکار رسید داخلی (برای هزینه بدون رسید)" />
          <UFormField label="توضیحات">
            <UTextarea v-model="form.description" :rows="2" class="w-full" />
          </UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="modalOpen = false">انصراف</UButton>
          <UButton color="primary" :loading="saving" @click="submitExpense">ثبت هزینه</UButton>
        </div>
      </template>
    </UModal>

    <UModal v-model:open="payModal" title="تسویه هزینه پرداخت‌نشده">
      <template #body>
        <div class="space-y-3">
          <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
          <UFormField label="حساب پرداخت‌کننده" required>
            <USelect v-model="payForm.accountId" :items="accountItems" class="w-full" />
          </UFormField>
          <UFormField label="تاریخ پرداخت" required>
            <SharedJalaliDateInput v-model="payForm.paidAt" />
          </UFormField>
          <UFormField label="شماره پیگیری">
            <UInput v-model="payForm.trackingNumber" dir="ltr" class="w-full" />
          </UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="payModal = false">انصراف</UButton>
          <UButton color="primary" :loading="saving" @click="submitPayNow">تأیید پرداخت</UButton>
        </div>
      </template>
    </UModal>

    <ExpensesBankExcelImportModal
      v-model="excelModalOpen"
      :categories="catsRes?.data || []"
      :accounts="accountsRes?.data || []"
      @imported="refresh"
      @categories-updated="refreshCategories"
    />

    <ExpensesCategoryManagerModal
      v-model="categoryModalOpen"
      type="EXPENSE"
      :categories="catsRes?.data || []"
      @updated="refreshCategories"
    />

    <ReceiptsInternalReceiptModal
      v-model="internalReceiptModal"
      :units="unitsRes?.data || []"
      :manager-name="buildingRes?.data?.managerName || ''"
      :prefill="internalReceiptPrefill"
      @issued="refresh"
    />

    <!-- مودال آپلود رسید خارجی مستقیم برای هزینه -->
    <UModal v-model:open="externalReceiptModal" title="ثبت و آپلود رسید خارجی برای هزینه">
      <template #body>
        <div class="space-y-3">
          <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
          <div v-if="externalReceiptTarget" class="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
            <div class="font-semibold text-slate-900">{{ externalReceiptTarget.title }}</div>
            <div class="mt-0.5">
              شماره هزینه: <span class="tabular-nums">{{ externalReceiptTarget.transactionNumber }}</span> •
              مبلغ: <SharedMoneyDisplay :value="externalReceiptTarget.amount" />
            </div>
          </div>
          <UFormField label="فایل رسید / فاکتور (JPG، PNG یا PDF)" required>
            <input
              type="file"
              accept=".jpg,.jpeg,.png,.pdf"
              class="block w-full text-xs text-slate-600"
              @change="onExternalFileChange"
            >
          </UFormField>
          <div class="grid grid-cols-2 gap-3">
            <UFormField label="پرداخت‌کننده">
              <UInput v-model="externalReceiptForm.payerName" class="w-full" />
            </UFormField>
            <UFormField label="دریافت‌کننده وجه">
              <UInput v-model="externalReceiptForm.receiverName" class="w-full" />
            </UFormField>
          </div>
          <UFormField label="بابت" required>
            <UInput v-model="externalReceiptForm.subject" class="w-full" />
          </UFormField>
          <UFormField label="تاریخ رسید" required>
            <SharedJalaliDateInput v-model="externalReceiptForm.issuedAt" />
          </UFormField>
          <UFormField label="شماره پیگیری">
            <UInput v-model="externalReceiptForm.trackingNumber" dir="ltr" class="w-full" />
          </UFormField>
          <UFormField label="توضیحات">
            <UTextarea v-model="externalReceiptForm.description" :rows="2" class="w-full" />
          </UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="externalReceiptModal = false">انصراف</UButton>
          <UButton color="primary" icon="i-lucide-upload" :loading="uploadingExternal" @click="submitExternalReceipt">
            آپلود و اتصال به هزینه
          </UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>
