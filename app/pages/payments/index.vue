<script setup>
import { PAYMENT_METHOD_LABELS, RESPONSIBLE_PARTY_LABELS, TRANSACTION_STATUS_LABELS } from '#shared/constants/index.js'
import { formatJalali } from '#shared/utils/jalali.js'

const api = useApi()
const route = useRoute()

const missingOnly = ref(false)
const unitFilter = ref('ALL')

const { data: txRes, pending, refresh } = await useFetch('/api/transactions', {
  query: computed(() => ({
    sourceType: 'UNIT_PAYMENT',
    unitId: unitFilter.value !== 'ALL' ? unitFilter.value : undefined,
    missingReceipt: missingOnly.value ? 'true' : undefined,
    pageSize: 100
  }))
})
const { data: unitsRes } = await useFetch('/api/units', { query: { pageSize: 200 } })
const { data: personsRes } = await useFetch('/api/persons', { query: { pageSize: 200 } })
const { data: accountsRes } = await useFetch('/api/accounts')

const payments = computed(() => txRes.value?.data || [])
const unitItems = computed(() => (unitsRes.value?.data || []).map((u) => ({ label: `واحد ${u.unitNumber}`, value: u.id })))
const personItems = computed(() => (personsRes.value?.data || []).map((p) => ({ label: p.fullName, value: p.id })))
const accountItems = computed(() => (accountsRes.value?.data || []).map((a) => ({ label: a.title, value: a.id })))
const methodItems = Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => ({ value, label }))
const roleItems = Object.entries(RESPONSIBLE_PARTY_LABELS).map(([value, label]) => ({ value, label }))

const modalOpen = ref(route.query.action === 'new')
const excelModalOpen = ref(false)
const saving = ref(false)
const issuingId = ref(null)
const errorMsg = ref('')
const fifoRows = ref([])
const fifoRemainder = ref('0')

const form = reactive({
  unitId: '',
  personId: '',
  payerRole: 'RESIDENT',
  accountId: '',
  amount: '',
  paidAt: '',
  paymentMethod: 'BANK_TRANSFER',
  trackingNumber: '',
  description: '',
  status: 'POSTED'
})

async function previewFifo() {
  if (!form.unitId || !form.amount) {
    fifoRows.value = []
    fifoRemainder.value = '0'
    return
  }
  try {
    const res = await api.post('/api/payments/fifo-preview', {
      unitId: form.unitId,
      amount: form.amount,
      payerRole: form.payerRole
    })
    fifoRows.value = (res.data.allocations || []).map((a) => ({
      ...a,
      allocatedAmount: String(a.allocatedAmount)
    }))
    fifoRemainder.value = String(res.data.unallocatedRemainder || '0')
  } catch {
    fifoRows.value = []
  }
}

watch(() => [form.unitId, form.amount, form.payerRole], previewFifo)

async function submitPayment() {
  saving.value = true
  errorMsg.value = ''
  try {
    const manualAllocations = fifoRows.value
      .filter((r) => r.allocatedAmount && BigInt(r.allocatedAmount) > 0n)
      .map((r) => ({ unitChargeId: r.unitChargeId, allocatedAmount: r.allocatedAmount }))

    await api.post('/api/payments', {
      ...form,
      personId: form.personId || null,
      accountId: form.accountId || null,
      allocationMode: manualAllocations.length > 0 ? 'MANUAL' : 'FIFO',
      allocations: manualAllocations.length > 0 ? manualAllocations : undefined
    })
    modalOpen.value = false
    form.amount = ''
    form.trackingNumber = ''
    form.description = ''
    fifoRows.value = []
    await refresh()
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    saving.value = false
  }
}

async function issueReceiptFor(payment) {
  issuingId.value = payment.id
  errorMsg.value = ''
  try {
    await api.post('/api/receipts/internal', { transactionId: payment.id })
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
    <SharedPageHeader title="واریزی واحدها" description="ثبت واریزی واحدها با پیش‌نمایش و ویرایش تخصیص خودکار FIFO و صدور رسید داخلی">
      <template #actions>
        <UButton color="neutral" variant="outline" icon="i-lucide-file-spreadsheet" @click="excelModalOpen = true">
          افزودن از اکسل صورت‌حساب
        </UButton>
        <UButton color="primary" icon="i-lucide-plus" @click="errorMsg = ''; modalOpen = true">
          ثبت واریزی جدید
        </UButton>
      </template>
    </SharedPageHeader>

    <UAlert v-if="errorMsg && !modalOpen" color="error" :title="errorMsg" />

    <div class="flex flex-wrap items-center gap-3">
      <USelect v-model="unitFilter" :items="[{ label: 'همه واحدها', value: 'ALL' }, ...unitItems]" class="w-48" />
      <UCheckbox v-model="missingOnly" label="فقط واریزی‌های فاقد رسید" />
      <UButton icon="i-lucide-refresh-cw" color="neutral" variant="outline" size="sm" :loading="pending" @click="refresh" />
    </div>

    <SharedEmptyState v-if="!pending && payments.length === 0" icon="i-lucide-hand-coins" title="پرداختی ثبت نشده است" />

    <div v-else class="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <table class="w-full text-right text-sm">
        <thead>
          <tr class="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
            <th class="px-4 py-3">شماره</th>
            <th class="px-4 py-3">واحد</th>
            <th class="px-4 py-3">پرداخت‌کننده</th>
            <th class="px-4 py-3">تاریخ</th>
            <th class="px-4 py-3">روش / حساب</th>
            <th class="px-4 py-3">مبلغ</th>
            <th class="px-4 py-3">وضعیت</th>
            <th class="px-4 py-3">رسید</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="p in payments" :key="p.id" class="hover:bg-slate-50">
            <td class="px-4 py-2.5 text-xs tabular-nums text-slate-500">{{ p.transactionNumber }}</td>
            <td class="px-4 py-2.5 font-semibold">{{ p.unit ? `واحد ${p.unit.unitNumber}` : '—' }}</td>
            <td class="px-4 py-2.5 text-xs">{{ p.person?.fullName || '—' }} ({{ RESPONSIBLE_PARTY_LABELS[p.payerRole] || '—' }})</td>
            <td class="px-4 py-2.5 text-xs tabular-nums">{{ formatJalali(p.paidAt || p.occurredAt) }}</td>
            <td class="px-4 py-2.5 text-xs">{{ PAYMENT_METHOD_LABELS[p.paymentMethod] || '—' }} / {{ p.account?.title || '—' }}</td>
            <td class="px-4 py-2.5 font-semibold text-teal-700"><SharedMoneyDisplay :value="p.amount" /></td>
            <td class="px-4 py-2.5"><UBadge size="xs" :color="p.status === 'POSTED' ? 'success' : 'neutral'" variant="subtle">{{ TRANSACTION_STATUS_LABELS[p.status] }}</UBadge></td>
            <td class="px-4 py-2.5">
              <div v-if="p.receipts?.length" class="text-xs font-medium text-teal-700">
                {{ p.receipts[0].receiptNumber }}
              </div>
              <UButton
                v-else-if="p.status === 'POSTED'"
                size="xs"
                color="neutral"
                variant="outline"
                icon="i-lucide-file-plus"
                :loading="issuingId === p.id"
                @click="issueReceiptFor(p)"
              >
                صدور رسید
              </UButton>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <UModal v-model:open="modalOpen" title="ثبت واریزی واحد">
      <template #body>
        <div class="space-y-3">
          <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
          <div class="grid grid-cols-2 gap-3">
            <UFormField label="واحد" required>
              <USelect v-model="form.unitId" :items="unitItems" placeholder="انتخاب واحد" class="w-full" />
            </UFormField>
            <UFormField label="نقش پرداخت‌کننده">
              <USelect v-model="form.payerRole" :items="roleItems" class="w-full" />
            </UFormField>
          </div>
          <UFormField label="شخص پرداخت‌کننده (اختیاری)">
            <USelect v-model="form.personId" :items="personItems" placeholder="انتخاب شخص" class="w-full" />
          </UFormField>
          <UFormField label="مبلغ پرداخت" required>
            <SharedMoneyInput v-model="form.amount" />
          </UFormField>
          <div class="grid grid-cols-2 gap-3">
            <UFormField label="روش پرداخت">
              <USelect v-model="form.paymentMethod" :items="methodItems" class="w-full" />
            </UFormField>
            <UFormField label="حساب مقصد" required>
              <USelect v-model="form.accountId" :items="accountItems" placeholder="انتخاب حساب" class="w-full" />
            </UFormField>
          </div>
          <UFormField label="تاریخ پرداخت" required>
            <SharedJalaliDateInput v-model="form.paidAt" />
          </UFormField>
          <UFormField label="شماره پیگیری بانکی">
            <UInput v-model="form.trackingNumber" dir="ltr" class="w-full" />
          </UFormField>

          <!-- پیش‌نمایش و ویرایش تخصیص FIFO -->
          <div v-if="fifoRows.length > 0" class="rounded-xl border border-teal-200 bg-teal-50/50 p-3 space-y-2">
            <div class="text-xs font-bold text-teal-900">تخصیص خودکار FIFO (قابل ویرایش قبل از ثبت)</div>
            <div v-for="r in fifoRows" :key="r.unitChargeId" class="flex items-center gap-2 text-xs">
              <span class="flex-1">{{ r.fiscalPeriodTitle }}</span>
              <SharedMoneyInput v-model="r.allocatedAmount" :show-words="false" class="w-40" />
            </div>
            <div v-if="BigInt(fifoRemainder) > 0n" class="text-[11px] text-teal-800">
              مازاد بستانکاری واحد: <SharedMoneyDisplay :value="fifoRemainder" />
            </div>
          </div>
          <div v-else-if="form.unitId && form.amount" class="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
            بدهی بازی برای این واحد یافت نشد؛ کل مبلغ به عنوان بستانکاری واحد ثبت می‌شود.
          </div>

          <UFormField label="توضیحات">
            <UTextarea v-model="form.description" :rows="2" class="w-full" />
          </UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="modalOpen = false">انصراف</UButton>
          <UButton color="primary" :loading="saving" @click="submitPayment">ثبت قطعی پرداخت</UButton>
        </div>
      </template>
    </UModal>

    <PaymentsBankExcelImportModal
      v-model="excelModalOpen"
      :units="unitsRes?.data || []"
      :accounts="accountsRes?.data || []"
      @imported="refresh"
    />
  </div>
</template>
