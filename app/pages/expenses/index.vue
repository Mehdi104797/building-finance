<script setup>
import { PAYMENT_METHOD_LABELS, TRANSACTION_STATUS_LABELS } from '#shared/constants/index.js'
import { formatJalali } from '#shared/utils/jalali.js'

const api = useApi()
const route = useRoute()

const statusFilter = ref('ALL')
const { data: txRes, pending, refresh } = await useFetch('/api/transactions', {
  query: computed(() => ({
    type: 'EXPENSE',
    status: statusFilter.value !== 'ALL' ? statusFilter.value : undefined,
    pageSize: 100
  }))
})
const { data: catsRes, refresh: refreshCategories } = await useFetch('/api/categories', { query: { type: 'EXPENSE' } })
const { data: accountsRes } = await useFetch('/api/accounts')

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

async function issueReceipt(exp) {
  issuingId.value = exp.id
  try {
    await api.post('/api/receipts/internal', { transactionId: exp.id })
    await refresh()
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    issuingId.value = null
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
            <th class="px-4 py-3">وقوع / پرداخت</th>
            <th class="px-4 py-3">مبلغ</th>
            <th class="px-4 py-3">وضعیت</th>
            <th class="px-4 py-3">عملیات</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="e in expenses" :key="e.id" class="hover:bg-slate-50">
            <td class="px-4 py-2.5 text-xs tabular-nums text-slate-500">{{ e.transactionNumber }}</td>
            <td class="px-4 py-2.5 font-medium">{{ e.title }}</td>
            <td class="px-4 py-2.5 text-xs">{{ e.category?.name || '—' }}</td>
            <td class="px-4 py-2.5 text-xs">{{ e.counterpartyName || e.person?.fullName || '—' }}</td>
            <td class="px-4 py-2.5 text-xs tabular-nums">
              {{ formatJalali(e.occurredAt) }} / {{ e.paidAt ? formatJalali(e.paidAt) : '—' }}
            </td>
            <td class="px-4 py-2.5 font-semibold text-rose-600"><SharedMoneyDisplay :value="e.amount" /></td>
            <td class="px-4 py-2.5">
              <UBadge size="xs" :color="e.status === 'POSTED' ? 'success' : (e.status === 'UNPAID' ? 'warning' : 'neutral')" variant="subtle">
                {{ TRANSACTION_STATUS_LABELS[e.status] }}
              </UBadge>
            </td>
            <td class="px-4 py-2.5">
              <div class="flex items-center gap-1.5">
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
                <span v-else class="text-xs text-teal-700">{{ e.receipts[0].receiptNumber }}</span>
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
  </div>
</template>
