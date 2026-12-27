<script setup>
import { formatCardNumber } from '#shared/utils/bank-card.js'
import { formatJalali } from '#shared/utils/jalali.js'

const api = useApi()
const search = ref('')
const selectedPeriodIds = ref([])
const copiedId = ref(null)

const { data: payeesRes, pending, refresh } = await useFetch('/api/expense-payees', {
  query: computed(() => ({
    search: search.value || undefined,
    fiscalPeriodIds: selectedPeriodIds.value.length > 0 ? selectedPeriodIds.value.join(',') : undefined
  }))
})
const { data: catsRes } = await useFetch('/api/categories', { query: { type: 'EXPENSE' } })
const { data: periodsRes } = await useFetch('/api/periods')

const payees = computed(() => payeesRes.value?.data || [])
const catItems = computed(() => [
  { label: 'بدون دسته‌بندی پیش‌فرض', value: 'NONE' },
  ...(catsRes.value?.data || []).map((c) => ({ label: c.name, value: c.id }))
])

const modalOpen = ref(false)
const editingId = ref(null)
const saving = ref(false)
const errorMsg = ref('')

const form = reactive({
  name: '',
  roleTitle: '',
  defaultCategoryId: 'NONE',
  cardNumber: '',
  iban: '',
  accountNumber: '',
  phone: '',
  description: ''
})

function openCreate() {
  editingId.value = null
  Object.assign(form, {
    name: '',
    roleTitle: '',
    defaultCategoryId: 'NONE',
    cardNumber: '',
    iban: '',
    accountNumber: '',
    phone: '',
    description: ''
  })
  errorMsg.value = ''
  modalOpen.value = true
}

function openEdit(p) {
  editingId.value = p.id
  Object.assign(form, {
    name: p.name || '',
    roleTitle: p.roleTitle || '',
    defaultCategoryId: p.defaultCategoryId || 'NONE',
    cardNumber: p.cardNumber ? formatCardNumber(p.cardNumber) : '',
    iban: p.iban || '',
    accountNumber: p.accountNumber || '',
    phone: p.phone || '',
    description: p.description || ''
  })
  errorMsg.value = ''
  modalOpen.value = true
}

async function savePayee() {
  saving.value = true
  errorMsg.value = ''
  try {
    const payload = {
      ...form,
      defaultCategoryId: form.defaultCategoryId !== 'NONE' ? form.defaultCategoryId : null
    }
    if (editingId.value) {
      await api.put(`/api/expense-payees/${editingId.value}`, payload)
    } else {
      await api.post('/api/expense-payees', payload)
    }
    modalOpen.value = false
    await refresh()
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    saving.value = false
  }
}

async function deletePayee(p) {
  errorMsg.value = ''
  try {
    await api.del(`/api/expense-payees/${p.id}`)
    await refresh()
  } catch (err) {
    errorMsg.value = err.message
  }
}

async function copyCard(text, id) {
  try {
    await navigator.clipboard.writeText(text)
    copiedId.value = id
    setTimeout(() => { if (copiedId.value === id) copiedId.value = null }, 1500)
  } catch {
    // در صورت عدم دسترسی کلیپ‌بورد
  }
}

// مودال گزارش مالی کامل یک کارت/دریافت‌کننده
const reportOpen = ref(false)
const reportTargetId = ref(null)
const reportPeriodIds = ref([])
const reportLoading = ref(false)
const reportData = ref(null)

async function loadPayeeReport() {
  if (!reportTargetId.value) return
  reportLoading.value = true
  try {
    const params = reportPeriodIds.value.length > 0
      ? `?fiscalPeriodIds=${encodeURIComponent(reportPeriodIds.value.join(','))}`
      : ''
    const res = await api.get(`/api/expense-payees/${reportTargetId.value}${params}`)
    reportData.value = res.data
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    reportLoading.value = false
  }
}

watch(reportPeriodIds, () => {
  if (reportOpen.value) loadPayeeReport()
})

function openReport(p) {
  reportTargetId.value = p.id
  reportPeriodIds.value = [...selectedPeriodIds.value]
  reportData.value = null
  reportOpen.value = true
  loadPayeeReport()
}
</script>

<template>
  <div class="space-y-4">
    <UAlert v-if="errorMsg && !modalOpen" color="error" :title="errorMsg" />

    <div class="flex flex-wrap items-center justify-between gap-3">
      <div class="flex flex-wrap items-center gap-3">
        <UInput v-model="search" icon="i-lucide-search" placeholder="جست‌وجوی نام، سمت، شماره کارت، شبا یا تلفن..." class="w-72" />
        <SharedPeriodMultiFilter v-model="selectedPeriodIds" :periods="periodsRes?.data || []" />
        <UButton icon="i-lucide-refresh-cw" color="neutral" variant="outline" size="sm" :loading="pending" @click="refresh" />
      </div>
      <UButton color="primary" icon="i-lucide-plus" @click="openCreate">
        افزودن کارت هزینه / پرسنل
      </UButton>
    </div>

    <SharedEmptyState
      v-if="!pending && payees.length === 0"
      icon="i-lucide-wallet-cards"
      title="کارت هزینه‌ای ثبت نشده است"
      description="شماره کارت‌های پرسنل، نگهبان‌ها، سرویس آسانسور و پیمانکاران را ثبت کنید تا هم سریع کپی شوند و هم جمع پرداختی به هر کدام را ببینید."
    >
      <template #action>
        <UButton color="primary" icon="i-lucide-plus" @click="openCreate">
          ثبت اولین کارت هزینه
        </UButton>
      </template>
    </SharedEmptyState>

    <div v-else class="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div
        v-for="p in payees"
        :key="p.id"
        class="flex flex-col justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-4"
      >
        <div class="space-y-2">
          <div class="flex items-start justify-between gap-2">
            <div>
              <div class="text-sm font-bold text-slate-900">{{ p.name }}</div>
              <div class="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-slate-700">
                <span v-if="p.roleTitle">{{ p.roleTitle }}</span>
                <UBadge v-if="p.defaultCategory" size="xs" color="neutral" variant="subtle">
                  {{ p.defaultCategory.name }}
                </UBadge>
              </div>
            </div>
            <div class="flex items-center gap-1">
              <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-pencil" @click="openEdit(p)" />
              <UButton size="xs" color="error" variant="ghost" icon="i-lucide-trash-2" @click="deletePayee(p)" />
            </div>
          </div>

          <div v-if="p.cardNumber" class="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
            <div>
              <div class="font-mono text-sm font-bold tracking-wider text-slate-900" dir="ltr">
                {{ formatCardNumber(p.cardNumber) }}
              </div>
              <div v-if="p.bankName" class="text-[11px] text-slate-700">{{ p.bankName }}</div>
            </div>
            <UButton
              size="xs"
              color="neutral"
              variant="outline"
              :icon="copiedId === `card-${p.id}` ? 'i-lucide-check' : 'i-lucide-copy'"
              @click="copyCard(p.cardNumber, `card-${p.id}`)"
            >
              {{ copiedId === `card-${p.id}` ? 'کپی شد' : 'کپی' }}
            </UButton>
          </div>

          <div v-if="p.iban || p.accountNumber || p.phone" class="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-slate-700">
            <span v-if="p.iban" class="font-mono" dir="ltr">شبا: {{ p.iban }}</span>
            <span v-if="p.accountNumber" class="font-mono" dir="ltr">حساب: {{ p.accountNumber }}</span>
            <span v-if="p.phone" dir="ltr">تلفن: {{ p.phone }}</span>
          </div>
          <p v-if="p.description" class="text-xs text-slate-700">{{ p.description }}</p>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <div class="text-xs">
            <span class="text-slate-700">جمع پرداختی:</span>
            <strong class="mr-1 text-rose-700"><SharedMoneyDisplay :value="p.totalPaid" /></strong>
            <span class="mr-1.5 text-[11px] text-slate-600">({{ p.paymentCount }} تراکنش)</span>
          </div>
          <UButton size="xs" color="primary" variant="soft" icon="i-lucide-bar-chart-3" @click="openReport(p)">
            مشاهده گزارش
          </UButton>
        </div>
      </div>
    </div>

    <!-- مودال افزودن / ویرایش -->
    <UModal v-model:open="modalOpen" :title="editingId ? 'ویرایش کارت هزینه' : 'افزودن کارت هزینه / پرسنل'">
      <template #body>
        <div class="space-y-3">
          <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <UFormField label="نام / عنوان دریافت‌کننده" required>
              <UInput v-model="form.name" placeholder="مثلاً آقای رضایی (نگهبان)" class="w-full" />
            </UFormField>
            <UFormField label="سمت / نوع خدمت">
              <UInput v-model="form.roleTitle" placeholder="مثلاً نگهبان شیفت شب / سرویس آسانسور" class="w-full" />
            </UFormField>
          </div>
          <UFormField label="دسته‌بندی هزینه پیش‌فرض">
            <USelect v-model="form.defaultCategoryId" :items="catItems" class="w-full" />
          </UFormField>
          <UFormField label="شماره کارت ۱۶ رقمی">
            <UInput v-model="form.cardNumber" dir="ltr" placeholder="6037-..." class="w-full font-mono" />
          </UFormField>
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <UFormField label="شماره شبا (اختیاری)">
              <UInput v-model="form.iban" dir="ltr" placeholder="IR..." class="w-full font-mono" />
            </UFormField>
            <UFormField label="شماره حساب (اختیاری)">
              <UInput v-model="form.accountNumber" dir="ltr" class="w-full font-mono" />
            </UFormField>
          </div>
          <UFormField label="شماره تماس (اختیاری)">
            <UInput v-model="form.phone" dir="ltr" placeholder="0912..." class="w-full" />
          </UFormField>
          <UFormField label="توضیحات">
            <UTextarea v-model="form.description" :rows="2" class="w-full" />
          </UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="modalOpen = false">انصراف</UButton>
          <UButton color="primary" :loading="saving" @click="savePayee">ذخیره</UButton>
        </div>
      </template>
    </UModal>

    <!-- مودال گزارش پرداختی‌های کارت/دریافت‌کننده -->
    <UModal
      v-model:open="reportOpen"
      :title="reportData ? `گزارش پرداختی‌ها به ${reportData.payee.name}` : 'گزارش مالی دریافت‌کننده'"
      :ui="{ content: 'sm:max-w-3xl' }"
    >
      <template #body>
        <div class="space-y-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <SharedPeriodMultiFilter v-model="reportPeriodIds" :periods="periodsRes?.data || []" />
            <div v-if="reportData" class="rounded-xl border border-rose-200 bg-rose-50 px-4 py-2 text-xs">
              <span class="text-rose-800">جمع کل پرداختی:</span>
              <strong class="mr-1.5 text-sm text-rose-900"><SharedMoneyDisplay :value="reportData.totalPaid" /></strong>
              <span class="mr-1.5 text-rose-800">({{ reportData.paymentCount }} پرداخت)</span>
            </div>
          </div>

          <div v-if="reportLoading" class="py-8 text-center text-xs text-slate-700">در حال بارگذاری گزارش...</div>
          <SharedEmptyState
            v-else-if="reportData && reportData.transactions.length === 0"
            icon="i-lucide-receipt"
            title="پرداختی به این کارت در بازه انتخاب‌شده ثبت نشده است"
          />
          <div v-else-if="reportData" class="max-h-96 overflow-auto rounded-xl border border-slate-200">
            <table class="w-full text-right text-xs">
              <thead class="sticky top-0 bg-slate-100 text-slate-700">
                <tr>
                  <th class="px-3 py-2.5">تاریخ</th>
                  <th class="px-3 py-2.5">عنوان / بابت</th>
                  <th class="px-3 py-2.5">دسته‌بندی</th>
                  <th class="px-3 py-2.5">مبلغ</th>
                  <th class="px-3 py-2.5">رسید</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 bg-white">
                <tr v-for="t in reportData.transactions" :key="t.id">
                  <td class="px-3 py-2 whitespace-nowrap tabular-nums text-slate-700">{{ formatJalali(t.paidAt || t.occurredAt) }}</td>
                  <td class="px-3 py-2">
                    <div class="font-medium text-slate-900">{{ t.title }}</div>
                    <div v-if="t.description" class="max-w-xs truncate text-[11px] text-slate-600" :title="t.description">{{ t.description }}</div>
                  </td>
                  <td class="px-3 py-2 text-slate-700">{{ t.category?.name || '—' }}</td>
                  <td class="px-3 py-2 font-bold text-rose-700"><SharedMoneyDisplay :value="t.amount" /></td>
                  <td class="px-3 py-2">
                    <NuxtLink
                      v-if="t.receipts?.length"
                      :to="`/receipts?search=${encodeURIComponent(t.receipts[0].receiptNumber)}`"
                      class="text-teal-700 hover:underline"
                    >
                      {{ t.receipts[0].receiptNumber }}
                    </NuxtLink>
                    <a
                      v-else-if="t.documents?.length"
                      :href="`/api/documents/${t.documents[0].document.id}/file`"
                      target="_blank"
                      class="text-teal-700 hover:underline"
                    >
                      مشاهده
                    </a>
                    <span v-else class="text-slate-600">—</span>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end">
          <UButton color="neutral" variant="outline" @click="reportOpen = false">بستن</UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>
