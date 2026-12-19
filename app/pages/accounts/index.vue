<script setup>
import { ACCOUNT_TYPE_LABELS } from '#shared/constants/index.js'

const api = useApi()
const { data, pending, refresh } = await useFetch('/api/accounts')
const accounts = computed(() => data.value?.data || [])
const accountItems = computed(() => accounts.value.map((a) => ({ label: a.title, value: a.id })))
const typeItems = Object.entries(ACCOUNT_TYPE_LABELS).map(([value, label]) => ({ value, label }))

const addModal = ref(false)
const transferModal = ref(false)
const saving = ref(false)
const errorMsg = ref('')

const form = reactive({
  title: '',
  type: 'BANK',
  bankName: '',
  accountNumber: '',
  openingBalance: '0',
  openingDate: '',
  description: ''
})

const transferForm = reactive({
  fromAccountId: '',
  toAccountId: '',
  amount: '',
  occurredAt: '',
  trackingNumber: '',
  description: ''
})

async function createAccount() {
  saving.value = true
  errorMsg.value = ''
  try {
    await api.post('/api/accounts', { ...form, openingBalance: form.openingBalance || '0' })
    addModal.value = false
    form.title = ''
    form.bankName = ''
    form.accountNumber = ''
    form.openingBalance = '0'
    form.description = ''
    await refresh()
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    saving.value = false
  }
}

async function submitTransfer() {
  saving.value = true
  errorMsg.value = ''
  try {
    await api.post('/api/accounts/transfer', transferForm)
    transferModal.value = false
    transferForm.amount = ''
    transferForm.trackingNumber = ''
    transferForm.description = ''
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
    <SharedPageHeader title="حساب‌های بانکی و صندوق" description="محاسبه موجودی زنده از موجودی افتتاحیه و تراکنش‌های قطعی">
      <template #actions>
        <UButton color="neutral" variant="outline" icon="i-lucide-arrow-left-right" @click="errorMsg = ''; transferModal = true">
          انتقال بین حساب‌ها
        </UButton>
        <UButton color="primary" icon="i-lucide-plus" @click="errorMsg = ''; addModal = true">
          افزودن حساب
        </UButton>
      </template>
    </SharedPageHeader>

    <SharedEmptyState v-if="!pending && accounts.length === 0" icon="i-lucide-landmark" title="حسابی تعریف نشده است" />

    <div v-else class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
      <div v-for="acc in accounts" :key="acc.id" class="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div class="flex items-start justify-between">
          <div>
            <h3 class="font-bold text-slate-900">{{ acc.title }}</h3>
            <p class="text-xs text-slate-500">{{ ACCOUNT_TYPE_LABELS[acc.type] }} {{ acc.bankName ? `- ${acc.bankName}` : '' }}</p>
          </div>
          <UBadge size="xs" color="neutral" variant="subtle">{{ acc.type }}</UBadge>
        </div>
        <div class="mt-4 rounded-xl bg-teal-50 p-3">
          <div class="text-[11px] text-teal-800">موجودی فعلی</div>
          <div class="mt-1 text-xl font-bold text-teal-900">
            <SharedMoneyDisplay :value="acc.balance" />
          </div>
        </div>
        <div class="mt-3 grid grid-cols-2 gap-2 text-[11px] text-slate-600">
          <div>موجودی اولیه: <SharedMoneyDisplay :value="acc.openingBalance" /></div>
          <div>ورودی‌ها: <SharedMoneyDisplay :value="acc.totalIn" /></div>
          <div>خروجی‌ها: <SharedMoneyDisplay :value="acc.totalOut" /></div>
          <div>خالص انتقال: <SharedMoneyDisplay :value="String(BigInt(acc.transferIn || 0) - BigInt(acc.transferOut || 0))" /></div>
        </div>
      </div>
    </div>

    <UModal v-model:open="addModal" title="تعریف حساب بانکی / صندوق">
      <template #body>
        <div class="space-y-4">
          <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
          <UFormField label="عنوان حساب" required>
            <UInput v-model="form.title" placeholder="مثلاً بانک ملی اصلی" class="w-full" />
          </UFormField>
          <div class="grid grid-cols-2 gap-3">
            <UFormField label="نوع حساب" required>
              <USelect v-model="form.type" :items="typeItems" class="w-full" />
            </UFormField>
            <UFormField label="نام بانک">
              <UInput v-model="form.bankName" class="w-full" />
            </UFormField>
          </div>
          <UFormField label="شماره حساب / کارت">
            <UInput v-model="form.accountNumber" dir="ltr" class="w-full" />
          </UFormField>
          <UFormField label="موجودی اولیه">
            <SharedMoneyInput v-model="form.openingBalance" />
          </UFormField>
          <UFormField label="تاریخ شروع موجودی" required>
            <SharedJalaliDateInput v-model="form.openingDate" />
          </UFormField>
          <UFormField label="توضیحات">
            <UTextarea v-model="form.description" :rows="2" class="w-full" />
          </UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="addModal = false">انصراف</UButton>
          <UButton color="primary" :loading="saving" @click="createAccount">ثبت حساب</UButton>
        </div>
      </template>
    </UModal>

    <UModal v-model:open="transferModal" title="انتقال وجه بین حساب‌ها">
      <template #body>
        <div class="space-y-4">
          <UAlert color="info" variant="subtle" description="انتقال بین حساب‌ها درآمد یا هزینه محسوب نمی‌شود." />
          <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
          <UFormField label="از حساب" required>
            <USelect v-model="transferForm.fromAccountId" :items="accountItems" placeholder="انتخاب مبدأ" class="w-full" />
          </UFormField>
          <UFormField label="به حساب" required>
            <USelect v-model="transferForm.toAccountId" :items="accountItems" placeholder="انتخاب مقصد" class="w-full" />
          </UFormField>
          <UFormField label="مبلغ" required>
            <SharedMoneyInput v-model="transferForm.amount" />
          </UFormField>
          <UFormField label="تاریخ انتقال" required>
            <SharedJalaliDateInput v-model="transferForm.occurredAt" />
          </UFormField>
          <UFormField label="شماره پیگیری">
            <UInput v-model="transferForm.trackingNumber" dir="ltr" class="w-full" />
          </UFormField>
          <UFormField label="توضیحات">
            <UTextarea v-model="transferForm.description" :rows="2" class="w-full" />
          </UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="transferModal = false">انصراف</UButton>
          <UButton color="primary" :loading="saving" @click="submitTransfer">ثبت انتقال</UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>
