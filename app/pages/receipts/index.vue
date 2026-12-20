<script setup>
import { RECEIPT_TYPE_LABELS, PAYMENT_METHOD_LABELS } from '#shared/constants/index.js'
import { formatJalali } from '#shared/utils/jalali.js'

const api = useApi()
const search = ref('')
const typeFilter = ref('ALL')

const { data, pending, refresh } = await useFetch('/api/receipts', {
  query: computed(() => ({
    search: search.value || undefined,
    type: typeFilter.value !== 'ALL' ? typeFilter.value : undefined,
    pageSize: 100
  }))
})
const { data: unitsRes } = await useFetch('/api/units', { query: { pageSize: 200 } })

const receipts = computed(() => data.value?.data || [])
const unitItems = computed(() => [{ label: 'ندارد', value: 'NONE' }, ...(unitsRes.value?.data || []).map((u) => ({ label: `واحد ${u.unitNumber}`, value: u.id }))])
const methodItems = Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => ({ value, label }))
const typeItems = [{ label: 'همه', value: 'ALL' }, ...Object.entries(RECEIPT_TYPE_LABELS).map(([value, label]) => ({ value, label }))]

const internalModal = ref(false)
const externalModal = ref(false)
const saving = ref(false)
const errorMsg = ref('')
const selectedFile = ref(null)

const internalForm = reactive({
  payerName: '',
  receiverName: '',
  amount: '',
  subject: '',
  unitId: 'NONE',
  paymentMethod: 'BANK_TRANSFER',
  trackingNumber: '',
  issuedAt: '',
  description: ''
})

const externalForm = reactive({
  payerName: '',
  receiverName: '',
  amount: '',
  subject: '',
  unitId: 'NONE',
  paymentMethod: 'BANK_TRANSFER',
  trackingNumber: '',
  issuedAt: '',
  description: ''
})

function onFileChange(e) {
  selectedFile.value = e?.target?.files?.[0] || null
}

async function submitInternal() {
  saving.value = true
  errorMsg.value = ''
  try {
    await api.post('/api/receipts/internal', {
      ...internalForm,
      unitId: internalForm.unitId && internalForm.unitId !== 'NONE' ? internalForm.unitId : null
    })
    internalModal.value = false
    await refresh()
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    saving.value = false
  }
}

async function submitExternal() {
  if (!selectedFile.value) {
    errorMsg.value = 'انتخاب فایل تصویر یا PDF الزامی است.'
    return
  }
  saving.value = true
  errorMsg.value = ''
  try {
    const fd = new FormData()
    fd.append('file', selectedFile.value)
    Object.entries(externalForm).forEach(([k, v]) => {
      if (v && v !== 'NONE') fd.append(k, String(v))
    })
    await api.post('/api/receipts/external', fd)
    externalModal.value = false
    selectedFile.value = null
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
    <SharedPageHeader title="رسیدها و بایگانی اسناد" description="تفکیک کامل رسیدهای داخلی (PNG و PDF) و رسیدهای خارجی آپلودشده (SHA-256)">
      <template #actions>
        <UButton color="neutral" variant="outline" icon="i-lucide-upload" @click="errorMsg = ''; externalModal = true">
          ثبت رسید خارجی
        </UButton>
        <UButton color="primary" icon="i-lucide-file-plus" @click="errorMsg = ''; internalModal = true">
          صدور رسید داخلی
        </UButton>
      </template>
    </SharedPageHeader>

    <div class="flex flex-wrap items-center gap-3">
      <UInput v-model="search" icon="i-lucide-search" placeholder="جست‌وجو شماره رسید، پرداخت‌کننده، بابت..." class="w-72" />
      <USelect v-model="typeFilter" :items="typeItems" class="w-40" />
      <UButton icon="i-lucide-refresh-cw" color="neutral" variant="outline" size="sm" :loading="pending" @click="refresh" />
    </div>

    <SharedEmptyState v-if="!pending && receipts.length === 0" icon="i-lucide-file-check-2" title="رسیدی بایگانی نشده است" />

    <div v-else class="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <table class="w-full text-right text-sm">
        <thead>
          <tr class="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
            <th class="px-4 py-3">شماره رسید</th>
            <th class="px-4 py-3">نوع</th>
            <th class="px-4 py-3">پرداخت‌کننده / بابت</th>
            <th class="px-4 py-3">واحد</th>
            <th class="px-4 py-3">تاریخ</th>
            <th class="px-4 py-3">مبلغ</th>
            <th class="px-4 py-3">فایل‌ها</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="r in receipts" :key="r.id" class="hover:bg-slate-50">
            <td class="px-4 py-2.5 text-xs font-bold tabular-nums">{{ r.receiptNumber }}</td>
            <td class="px-4 py-2.5">
              <UBadge size="xs" :color="r.type === 'INTERNAL' ? 'primary' : 'neutral'" variant="subtle">
                {{ RECEIPT_TYPE_LABELS[r.type] }}
              </UBadge>
            </td>
            <td class="px-4 py-2.5 text-xs">
              <div class="font-medium text-slate-900">{{ r.payerName }}</div>
              <div class="text-slate-500">{{ r.subject }}</div>
            </td>
            <td class="px-4 py-2.5 text-xs">{{ r.unit ? `واحد ${r.unit.unitNumber}` : '—' }}</td>
            <td class="px-4 py-2.5 text-xs tabular-nums">{{ formatJalali(r.issuedAt) }}</td>
            <td class="px-4 py-2.5"><SharedMoneyDisplay :value="r.amount" /></td>
            <td class="px-4 py-2.5">
              <div class="flex items-center gap-1.5">
                <UButton v-if="r.pdfDocument" :to="`/api/documents/${r.pdfDocument.id}/file`" target="_blank" external size="xs" color="neutral" variant="outline">PDF</UButton>
                <UButton v-if="r.pngDocument" :to="`/api/documents/${r.pngDocument.id}/file`" target="_blank" external size="xs" color="neutral" variant="outline">PNG</UButton>
                <UButton v-if="r.fileDocument" :to="`/api/documents/${r.fileDocument.id}/file`" target="_blank" external size="xs" color="neutral" variant="outline">مشاهده</UButton>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <UModal v-model:open="internalModal" title="صدور رسید داخلی (بدون ثبت تراکنش جدید)">
      <template #body>
        <div class="space-y-3">
          <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
          <div class="grid grid-cols-2 gap-3">
            <UFormField label="پرداخت‌کننده" required><UInput v-model="internalForm.payerName" class="w-full" /></UFormField>
            <UFormField label="دریافت‌کننده" required><UInput v-model="internalForm.receiverName" class="w-full" /></UFormField>
          </div>
          <UFormField label="مبلغ" required><SharedMoneyInput v-model="internalForm.amount" /></UFormField>
          <UFormField label="بابت" required><UInput v-model="internalForm.subject" class="w-full" /></UFormField>
          <div class="grid grid-cols-2 gap-3">
            <UFormField label="واحد"><USelect v-model="internalForm.unitId" :items="unitItems" class="w-full" /></UFormField>
            <UFormField label="روش پرداخت"><USelect v-model="internalForm.paymentMethod" :items="methodItems" class="w-full" /></UFormField>
          </div>
          <UFormField label="تاریخ صدور" required><SharedJalaliDateInput v-model="internalForm.issuedAt" /></UFormField>
          <UFormField label="شماره پیگیری"><UInput v-model="internalForm.trackingNumber" dir="ltr" class="w-full" /></UFormField>
          <UFormField label="توضیحات"><UTextarea v-model="internalForm.description" :rows="2" class="w-full" /></UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="internalModal = false">انصراف</UButton>
          <UButton color="primary" :loading="saving" @click="submitInternal">صدور PNG و PDF</UButton>
        </div>
      </template>
    </UModal>

    <UModal v-model:open="externalModal" title="ثبت و آپلود رسید خارجی">
      <template #body>
        <div class="space-y-3">
          <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
          <UFormField label="فایل رسید (JPG، PNG یا PDF)" required>
            <input type="file" accept=".jpg,.jpeg,.png,.pdf" class="block w-full text-xs text-slate-600" @change="onFileChange">
          </UFormField>
          <div class="grid grid-cols-2 gap-3">
            <UFormField label="پرداخت‌کننده"><UInput v-model="externalForm.payerName" class="w-full" /></UFormField>
            <UFormField label="دریافت‌کننده"><UInput v-model="externalForm.receiverName" class="w-full" /></UFormField>
          </div>
          <UFormField label="مبلغ" required><SharedMoneyInput v-model="externalForm.amount" /></UFormField>
          <UFormField label="بابت" required><UInput v-model="externalForm.subject" class="w-full" /></UFormField>
          <UFormField label="تاریخ رسید" required><SharedJalaliDateInput v-model="externalForm.issuedAt" /></UFormField>
          <UFormField label="شماره پیگیری"><UInput v-model="externalForm.trackingNumber" dir="ltr" class="w-full" /></UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="externalModal = false">انصراف</UButton>
          <UButton color="primary" :loading="saving" @click="submitExternal">آپلود و ثبت</UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>
