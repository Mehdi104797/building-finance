<script setup>
import { PAYMENT_METHOD_LABELS, TRANSACTION_SOURCE_LABELS } from '#shared/constants/index.js'
import { formatJalali } from '#shared/utils/jalali.js'

const api = useApi()
const route = useRoute()

const selectedPeriodIds = ref([])
const sourceFilter = ref('MISC_INCOME')

const { data: txRes, pending, refresh } = await useFetch('/api/transactions', {
  query: computed(() => ({
    type: 'INCOME',
    fiscalPeriodIds: selectedPeriodIds.value.length > 0 ? selectedPeriodIds.value.join(',') : undefined,
    sourceType: sourceFilter.value !== 'ALL' ? sourceFilter.value : undefined,
    pageSize: 100
  }))
})
const { data: catsRes } = await useFetch('/api/categories', { query: { type: 'INCOME' } })
const { data: accountsRes } = await useFetch('/api/accounts')
const { data: unitsRes } = await useFetch('/api/units', { query: { pageSize: 200 } })
const { data: periodsRes } = await useFetch('/api/periods')

const periodItems = computed(() => (periodsRes.value?.data || []).map((p) => ({ label: p.title, value: p.id })))
const sourceItems = [
  { label: 'همه منابع', value: 'ALL' },
  { label: 'فقط سایر درآمدها', value: 'MISC_INCOME' },
  { label: 'فقط واریزی واحدها', value: 'UNIT_PAYMENT' }
]

const incomes = computed(() => txRes.value?.data || [])
// جلوگیری از ثبت مجدد شارژ واحدها در فرم درآمدهای متفرقه
const miscCategoryItems = computed(() =>
  (catsRes.value?.data || [])
    .filter((c) => c.code !== 'INC_UNIT_CHARGE')
    .map((c) => ({ label: c.name, value: c.id }))
)
const accountItems = computed(() => (accountsRes.value?.data || []).map((a) => ({ label: a.title, value: a.id })))
const unitItems = computed(() => (unitsRes.value?.data || []).map((u) => ({ label: `واحد ${u.unitNumber}`, value: u.id })))
const methodItems = Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => ({ value, label }))

const modalOpen = ref(route.query.action === 'new')
const saving = ref(false)
const errorMsg = ref('')

const form = reactive({
  title: '',
  categoryId: '',
  accountId: '',
  unitId: 'NONE',
  counterpartyName: '',
  amount: '',
  paidAt: '',
  paymentMethod: 'BANK_TRANSFER',
  trackingNumber: '',
  description: ''
})

async function submitIncome() {
  saving.value = true
  errorMsg.value = ''
  try {
    await api.post('/api/incomes', {
      ...form,
      unitId: form.unitId && form.unitId !== 'NONE' ? form.unitId : null
    })
    modalOpen.value = false
    form.title = ''
    form.amount = ''
    form.counterpartyName = ''
    form.trackingNumber = ''
    form.description = ''
    await refresh()
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="space-y-5">
    <SharedPageHeader title="درآمدهای ساختمان" description="نمایش یکپارچه از دفتر مالی مرکزی (تفکیک شارژ دریافتی واحدها و سایر درآمدها)">
      <template #actions>
        <UButton color="primary" icon="i-lucide-plus" @click="errorMsg = ''; modalOpen = true">
          ثبت درآمد متفرقه
        </UButton>
      </template>
    </SharedPageHeader>

    <UAlert
      color="info"
      variant="subtle"
      icon="i-lucide-shield-check"
      description="به‌صورت پیش‌فرض فقط درآمدهای متفرقه (شامل واریزی‌هایی که در ورود اکسل به‌عنوان «درآمد» مشخص شده‌اند) نمایش داده می‌شوند. برای مشاهده واریزی واحدها می‌توانید فیلتر منبع را تغییر دهید."
    />

    <div class="flex flex-wrap items-center gap-3">
      <SharedPeriodMultiFilter v-model="selectedPeriodIds" :periods="periodsRes?.data || []" />
      <USelect v-model="sourceFilter" :items="sourceItems" class="w-48" />
      <UButton icon="i-lucide-refresh-cw" color="neutral" variant="outline" size="sm" :loading="pending" @click="refresh" />
    </div>

    <SharedEmptyState v-if="!pending && incomes.length === 0" icon="i-lucide-trending-up" title="درآمدی ثبت نشده است" />

    <div v-else class="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <table class="w-full text-right text-sm">
        <thead>
          <tr class="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
            <th class="px-4 py-3">شماره</th>
            <th class="px-4 py-3">عنوان</th>
            <th class="px-4 py-3">منشأ</th>
            <th class="px-4 py-3">دسته‌بندی</th>
            <th class="px-4 py-3">تاریخ دریافت</th>
            <th class="px-4 py-3 text-left">مبلغ</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="i in incomes" :key="i.id" class="hover:bg-slate-50">
            <td class="px-4 py-2.5 text-xs tabular-nums text-slate-700">{{ i.transactionNumber }}</td>
            <td class="px-4 py-2.5 font-medium">{{ i.title }}</td>
            <td class="px-4 py-2.5">
              <UBadge size="xs" :color="i.sourceType === 'UNIT_PAYMENT' ? 'primary' : 'neutral'" variant="subtle">
                {{ TRANSACTION_SOURCE_LABELS[i.sourceType] }}
              </UBadge>
            </td>
            <td class="px-4 py-2.5 text-xs">{{ i.category?.name || '—' }}</td>
            <td class="px-4 py-2.5 text-xs tabular-nums">{{ formatJalali(i.paidAt || i.occurredAt) }}</td>
            <td class="px-4 py-2.5 text-left font-semibold text-teal-700"><SharedMoneyDisplay :value="i.amount" /></td>
          </tr>
        </tbody>
      </table>
    </div>

    <UModal v-model:open="modalOpen" title="ثبت سایر درآمدهای ساختمان">
      <template #body>
        <div class="space-y-3">
          <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
          <UFormField label="عنوان درآمد" required>
            <UInput v-model="form.title" placeholder="مثلاً اجاره پشت‌بام" class="w-full" />
          </UFormField>
          <UFormField label="دسته‌بندی" required>
            <USelect v-model="form.categoryId" :items="miscCategoryItems" class="w-full" />
          </UFormField>
          <UFormField label="مبلغ" required>
            <SharedMoneyInput v-model="form.amount" />
          </UFormField>
          <div class="grid grid-cols-2 gap-3">
            <UFormField label="حساب مقصد" required>
              <USelect v-model="form.accountId" :items="accountItems" class="w-full" />
            </UFormField>
            <UFormField label="روش دریافت">
              <USelect v-model="form.paymentMethod" :items="methodItems" class="w-full" />
            </UFormField>
          </div>
          <UFormField label="تاریخ دریافت" required>
            <SharedJalaliDateInput v-model="form.paidAt" />
          </UFormField>
          <UFormField label="پرداخت‌کننده">
            <UInput v-model="form.counterpartyName" class="w-full" />
          </UFormField>
          <UFormField label="واحد مرتبط (اختیاری)">
            <USelect v-model="form.unitId" :items="[{ label: 'ندارد', value: 'NONE' }, ...unitItems]" class="w-full" />
          </UFormField>
          <UFormField label="توضیحات">
            <UTextarea v-model="form.description" :rows="2" class="w-full" />
          </UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="modalOpen = false">انصراف</UButton>
          <UButton color="primary" :loading="saving" @click="submitIncome">ثبت درآمد</UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>
