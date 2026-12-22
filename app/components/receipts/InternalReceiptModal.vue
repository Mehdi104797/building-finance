<script setup>
import { PAYMENT_METHOD_LABELS } from '#shared/constants/index.js'
import { toJalaliParts } from '#shared/utils/jalali.js'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  units: { type: Array, default: () => [] },
  managerName: { type: String, default: '' },
  prefill: { type: Object, default: null }
})

const emit = defineEmits(['update:modelValue', 'issued'])
const api = useApi()

const isOpen = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v)
})

const saving = ref(false)
const errorMsg = ref('')

const templateItems = [
  { label: 'رسید دریافت وجه (دوامضایی / چندبدهی)', value: 'PAYMENT_RECEIPT' },
  { label: 'صورت‌جلسه هزینه / خرید بدون فاکتور (سه‌امضایی)', value: 'EXPENSE_MINUTES' }
]
const unitItems = computed(() => [
  { label: 'ندارد / مشاعات', value: 'NONE' },
  ...props.units.map((u) => ({ label: `واحد ${u.unitNumber}`, value: u.id }))
])
const methodItems = Object.entries(PAYMENT_METHOD_LABELS).map(([value, label]) => ({ value, label }))

const form = reactive({
  transactionId: null,
  templateType: 'PAYMENT_RECEIPT',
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

const signatories = ref([])
const lineItems = ref([])

function defaultSignatoriesFor(type) {
  if (type === 'EXPENSE_MINUTES') {
    return [
      { role: 'مدیر ساختمان', name: props.managerName || form.payerName || '', useBuildingStamp: true },
      { role: 'شاهد اول', name: '', useBuildingStamp: false },
      { role: 'شاهد دوم', name: '', useBuildingStamp: false }
    ]
  }
  return [
    { role: 'پرداخت‌کننده', name: form.payerName || '', useBuildingStamp: false },
    { role: 'دریافت‌کننده / مدیر ساختمان', name: form.receiverName || props.managerName || '', useBuildingStamp: true }
  ]
}

function applyPrefill() {
  errorMsg.value = ''
  const p = props.prefill || {}
  const tType = p.templateType || 'PAYMENT_RECEIPT'
  let dateStr = p.issuedAt || ''
  if (!dateStr && p.rawDate) {
    const j = toJalaliParts(p.rawDate)
    if (j) dateStr = `${j.jy}/${String(j.jm).padStart(2, '0')}/${String(j.jd).padStart(2, '0')}`
  }

  Object.assign(form, {
    transactionId: p.transactionId || null,
    templateType: tType,
    payerName: p.payerName || '',
    receiverName: p.receiverName || (tType === 'PAYMENT_RECEIPT' ? props.managerName || '' : ''),
    amount: p.amount ? String(p.amount) : '',
    subject: p.subject || '',
    unitId: p.unitId || 'NONE',
    paymentMethod: p.paymentMethod || 'BANK_TRANSFER',
    trackingNumber: p.trackingNumber || '',
    issuedAt: dateStr,
    description: p.description || ''
  })

  signatories.value = Array.isArray(p.signatories) && p.signatories.length > 0
    ? p.signatories.map((s) => ({ ...s }))
    : defaultSignatoriesFor(tType)

  lineItems.value = Array.isArray(p.lineItems) ? p.lineItems.map((it) => ({ ...it })) : []
}

watch(isOpen, (open) => {
  if (open) applyPrefill()
})

function onTemplateChange(newType) {
  form.templateType = newType
  signatories.value = defaultSignatoriesFor(newType)
}

function addSignatory() {
  if (signatories.value.length >= 5) return
  signatories.value.push({ role: 'شاهد / امضاکننده', name: '', useBuildingStamp: false })
}

function removeSignatory(idx) {
  if (signatories.value.length <= 1) return
  signatories.value.splice(idx, 1)
}

function addLineItem() {
  lineItems.value.push({ title: '', amount: '' })
}

function removeLineItem(idx) {
  lineItems.value.splice(idx, 1)
}

function syncTotalFromLineItems() {
  let sum = 0n
  for (const it of lineItems.value) {
    if (it.amount && /^\d+$/.test(String(it.amount))) {
      sum += BigInt(it.amount)
    }
  }
  if (sum > 0n) form.amount = sum.toString()
}

async function submit() {
  const validSignatories = signatories.value.filter((s) => s.role && s.role.trim())
  if (validSignatories.length === 0) {
    errorMsg.value = 'حداقل یک امضاکننده با عنوان سمت تعریف کنید.'
    return
  }

  const cleanLineItems = lineItems.value
    .filter((it) => it.title && it.title.trim() && it.amount && BigInt(it.amount) > 0n)
    .map((it) => ({ title: it.title.trim(), amount: String(it.amount) }))

  saving.value = true
  errorMsg.value = ''
  try {
    const res = await api.post('/api/receipts/internal', {
      transactionId: form.transactionId || null,
      templateType: form.templateType,
      payerName: form.payerName,
      receiverName: form.receiverName,
      amount: form.amount,
      subject: form.subject,
      unitId: form.unitId && form.unitId !== 'NONE' ? form.unitId : null,
      paymentMethod: form.paymentMethod,
      trackingNumber: form.trackingNumber || null,
      issuedAt: form.issuedAt || null,
      description: form.description,
      signatories: validSignatories.map((s) => ({
        role: s.role.trim(),
        name: (s.name || '').trim(),
        useBuildingStamp: Boolean(s.useBuildingStamp)
      })),
      lineItems: cleanLineItems.length > 0 ? cleanLineItems : undefined
    })
    isOpen.value = false
    emit('issued', res.data)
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
    :title="form.templateType === 'EXPENSE_MINUTES' ? 'صدور صورت‌جلسه هزینه / سند بدون فاکتور' : 'صدور رسید داخلی (بدون ثبت تراکنش جدید)'"
    :ui="{ content: 'sm:max-w-2xl' }"
  >
    <template #body>
      <div class="space-y-4">
        <UAlert v-if="errorMsg" color="error" :title="errorMsg" />

        <UFormField label="نوع قالب سند">
          <USelect
            :model-value="form.templateType"
            :items="templateItems"
            class="w-full"
            @update:model-value="onTemplateChange"
          />
        </UFormField>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UFormField :label="form.templateType === 'EXPENSE_MINUTES' ? 'پرداخت‌کننده (ساختمان / مدیر)' : 'پرداخت‌کننده'" required>
            <UInput v-model="form.payerName" class="w-full" />
          </UFormField>
          <UFormField :label="form.templateType === 'EXPENSE_MINUTES' ? 'فروشنده / انجام‌دهنده / خریدار' : 'دریافت‌کننده'" required>
            <UInput v-model="form.receiverName" class="w-full" />
          </UFormField>
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <UFormField label="مبلغ کل" required>
            <SharedMoneyInput v-model="form.amount" />
          </UFormField>
          <UFormField label="تاریخ صدور" required>
            <SharedJalaliDateInput v-model="form.issuedAt" />
          </UFormField>
        </div>

        <UFormField label="بابت / عنوان سند" required>
          <UInput v-model="form.subject" placeholder="مثلاً خرید گازوئیل موتورخانه یا پرداخت شارژ و آب..." class="w-full" />
        </UFormField>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <UFormField label="واحد / مشاعات">
            <USelect v-model="form.unitId" :items="unitItems" class="w-full" />
          </UFormField>
          <UFormField label="روش پرداخت">
            <USelect v-model="form.paymentMethod" :items="methodItems" class="w-full" />
          </UFormField>
          <UFormField label="شماره پیگیری">
            <UInput v-model="form.trackingNumber" dir="ltr" class="w-full" />
          </UFormField>
        </div>

        <!-- ریز اقلام / بدهی‌ها -->
        <div class="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2">
          <div class="flex items-center justify-between">
            <span class="text-xs font-bold text-slate-700">ریز اقلام / بدهی‌ها (اختیاری — مثلاً شارژ + پول آب)</span>
            <div class="flex items-center gap-1.5">
              <UButton v-if="lineItems.length > 0" size="xs" color="neutral" variant="outline" @click="syncTotalFromLineItems">
                محاسبه جمع کل
              </UButton>
              <UButton size="xs" color="primary" variant="soft" icon="i-lucide-plus" @click="addLineItem">
                افزودن ردیف
              </UButton>
            </div>
          </div>
          <div v-for="(item, idx) in lineItems" :key="idx" class="flex items-center gap-2">
            <UInput v-model="item.title" size="xs" placeholder="شرح مورد (مثلاً شارژ آبان)" class="flex-1" />
            <div class="w-40">
              <SharedMoneyInput v-model="item.amount" />
            </div>
            <UButton size="xs" color="error" variant="ghost" icon="i-lucide-trash-2" @click="removeLineItem(idx)" />
          </div>
        </div>

        <UFormField :label="form.templateType === 'EXPENSE_MINUTES' ? 'شرح کامل خرید / خدمات انجام‌شده' : 'توضیحات'">
          <UTextarea
            v-model="form.description"
            :rows="form.templateType === 'EXPENSE_MINUTES' ? 3 : 2"
            placeholder="جزئیات کامل کار انجام‌شده، مقدار کالا یا توضیحات تکمیلی..."
            class="w-full"
          />
        </UFormField>

        <!-- بخش امضاکنندگان -->
        <div class="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-2.5">
          <div class="flex items-center justify-between">
            <div>
              <div class="text-xs font-bold text-slate-700">امضاکنندگان سند ({{ signatories.length }} نفر)</div>
              <div class="text-[11px] text-slate-500">اگر نام را خالی بگذارید، جای خط‌چین برای نوشتن با خودکار چاپ می‌شود.</div>
            </div>
            <UButton
              size="xs"
              color="primary"
              variant="soft"
              icon="i-lucide-user-plus"
              :disabled="signatories.length >= 5"
              @click="addSignatory"
            >
              افزودن امضاکننده
            </UButton>
          </div>

          <div v-for="(sig, idx) in signatories" :key="idx" class="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-white p-2">
            <UInput v-model="sig.role" size="xs" placeholder="سمت (مثلاً مدیر / شاهد اول)" class="w-40" />
            <UInput v-model="sig.name" size="xs" placeholder="نام و نام خانوادگی (اختیاری)" class="min-w-44 flex-1" />
            <UCheckbox v-model="sig.useBuildingStamp" label="مهر ساختمان" />
            <UButton
              v-if="signatories.length > 1"
              size="xs"
              color="error"
              variant="ghost"
              icon="i-lucide-x"
              @click="removeSignatory(idx)"
            />
          </div>
        </div>
      </div>
    </template>
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="outline" @click="isOpen = false">انصراف</UButton>
        <UButton color="primary" icon="i-lucide-printer" :loading="saving" @click="submit">
          صدور PNG و PDF
        </UButton>
      </div>
    </template>
  </UModal>
</template>
