<script setup>
import { CHARGE_TYPE_LABELS, RESPONSIBLE_PARTY_LABELS } from '#shared/constants/index.js'
import { formatJalali } from '#shared/utils/jalali.js'

const api = useApi()
const { data: chargesRes, refresh, pending } = await useFetch('/api/charges', { query: { pageSize: 200 } })
const { data: unitsRes } = await useFetch('/api/units', { query: { pageSize: 200 } })
const { data: periodsRes } = await useFetch('/api/periods')
const { data: balancesRes, refresh: refreshBalances } = await useFetch('/api/reports/units')

const charges = computed(() => chargesRes.value?.data || [])
const units = computed(() => unitsRes.value?.data || [])
const balanceRows = computed(() => balancesRes.value?.data || [])
const unitItems = computed(() => units.value.map((u) => ({ label: `واحد ${u.unitNumber}`, value: u.id })))
const periodItems = computed(() => (periodsRes.value?.data || []).map((p) => ({ label: p.title, value: p.id })))

const activeTab = ref('charges')
const singleModal = ref(false)
const bulkModal = ref(false)
const creditModal = ref(false)
const saving = ref(false)
const errorMsg = ref('')

const singleForm = reactive({
  unitId: '',
  fiscalPeriodId: '',
  chargeType: 'MONTHLY_CHARGE',
  responsiblePartyType: 'RESIDENT',
  amount: '',
  dueDate: '',
  description: ''
})

const bulkForm = reactive({
  fiscalPeriodId: '',
  chargeType: 'MONTHLY_CHARGE',
  responsiblePartyType: 'RESIDENT',
  dueDate: '',
  defaultAmount: '',
  description: '',
  items: []
})

const creditForm = reactive({
  unitId: '',
  payerRole: 'RESIDENT',
  amount: '',
  occurredAt: '',
  description: ''
})

function openBulkModal() {
  errorMsg.value = ''
  bulkForm.items = units.value.map((u) => ({
    unitId: u.id,
    unitNumber: u.unitNumber,
    selected: true,
    amount: bulkForm.defaultAmount || ''
  }))
  bulkModal.value = true
}

function applyDefaultToAll() {
  for (const item of bulkForm.items) {
    if (item.selected) item.amount = bulkForm.defaultAmount
  }
}

async function submitSingle() {
  saving.value = true
  errorMsg.value = ''
  try {
    await api.post('/api/charges', {
      ...singleForm,
      fiscalPeriodId: singleForm.fiscalPeriodId || null
    })
    singleModal.value = false
    await Promise.all([refresh(), refreshBalances()])
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    saving.value = false
  }
}

async function submitBulk() {
  saving.value = true
  errorMsg.value = ''
  try {
    const selectedItems = bulkForm.items
      .filter((i) => i.selected && i.amount)
      .map((i) => ({ unitId: i.unitId, amount: i.amount }))
    await api.post('/api/charges/bulk', {
      fiscalPeriodId: bulkForm.fiscalPeriodId || null,
      chargeType: bulkForm.chargeType,
      responsiblePartyType: bulkForm.responsiblePartyType,
      dueDate: bulkForm.dueDate,
      description: bulkForm.description,
      items: selectedItems
    })
    bulkModal.value = false
    await Promise.all([refresh(), refreshBalances()])
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    saving.value = false
  }
}

async function submitOpeningCredit() {
  saving.value = true
  errorMsg.value = ''
  try {
    await api.post('/api/charges/opening-credit', creditForm)
    creditModal.value = false
    await Promise.all([refresh(), refreshBalances()])
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    saving.value = false
  }
}

const roleItems = Object.entries(RESPONSIBLE_PARTY_LABELS).map(([value, label]) => ({ value, label }))
const chargeTypeItems = Object.entries(CHARGE_TYPE_LABELS).map(([value, label]) => ({ value, label }))
</script>

<template>
  <div class="space-y-5">
    <SharedPageHeader title="شارژ و بدهی واحدها" description="تعریف شارژ تکی/گروهی، بدهی و بستانکاری اولیه و گزارش بدهکاران/بستانکاران">
      <template #actions>
        <UButton color="neutral" variant="outline" icon="i-lucide-plus-circle" @click="errorMsg = ''; creditModal = true">
          بستانکاری اولیه
        </UButton>
        <UButton color="neutral" variant="outline" icon="i-lucide-layers" @click="openBulkModal">
          شارژ گروهی
        </UButton>
        <UButton color="primary" icon="i-lucide-plus" @click="errorMsg = ''; singleModal = true">
          شارژ / بدهی تکی
        </UButton>
      </template>
    </SharedPageHeader>

    <div class="flex gap-2">
      <UButton :color="activeTab === 'charges' ? 'primary' : 'neutral'" :variant="activeTab === 'charges' ? 'solid' : 'outline'" size="sm" @click="activeTab = 'charges'">
        لیست شارژها و مطالبات
      </UButton>
      <UButton :color="activeTab === 'balances' ? 'primary' : 'neutral'" :variant="activeTab === 'balances' ? 'solid' : 'outline'" size="sm" @click="activeTab = 'balances'">
        بدهکاران و بستانکاران
      </UButton>
    </div>

    <div v-if="activeTab === 'charges'">
      <SharedEmptyState v-if="!pending && charges.length === 0" icon="i-lucide-receipt-text" title="شارژی ثبت نشده است" />
      <div v-else class="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table class="w-full text-right text-sm">
          <thead>
            <tr class="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
              <th class="px-4 py-3">واحد</th>
              <th class="px-4 py-3">دوره</th>
              <th class="px-4 py-3">نوع</th>
              <th class="px-4 py-3">مسئول</th>
              <th class="px-4 py-3">سررسید</th>
              <th class="px-4 py-3">مبلغ</th>
              <th class="px-4 py-3">مانده بدهی</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-for="c in charges" :key="c.id" class="hover:bg-slate-50">
              <td class="px-4 py-2.5 font-semibold">واحد {{ c.unit.unitNumber }}</td>
              <td class="px-4 py-2.5 text-xs">{{ c.fiscalPeriod.title }}</td>
              <td class="px-4 py-2.5 text-xs">{{ CHARGE_TYPE_LABELS[c.chargeType] }}</td>
              <td class="px-4 py-2.5 text-xs">{{ RESPONSIBLE_PARTY_LABELS[c.responsiblePartyType] }}</td>
              <td class="px-4 py-2.5 text-xs tabular-nums">{{ formatJalali(c.dueDate) }}</td>
              <td class="px-4 py-2.5"><SharedMoneyDisplay :value="c.amount" /></td>
              <td class="px-4 py-2.5 font-semibold" :class="BigInt(c.remainingAmount) > 0n ? 'text-rose-600' : 'text-teal-700'">
                <SharedMoneyDisplay :value="c.remainingAmount" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div v-else class="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <table class="w-full text-right text-sm">
        <thead>
          <tr class="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
            <th class="px-4 py-3">واحد</th>
            <th class="px-4 py-3">بدهی مالک</th>
            <th class="px-4 py-3">بدهی ساکن</th>
            <th class="px-4 py-3">کل بدهی</th>
            <th class="px-4 py-3">کل بستانکاری</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="row in balanceRows" :key="row.unitId" class="hover:bg-slate-50">
            <td class="px-4 py-2.5 font-semibold">واحد {{ row.unitNumber }}</td>
            <td class="px-4 py-2.5 text-xs"><SharedMoneyDisplay :value="row.owner.debtAmount" /></td>
            <td class="px-4 py-2.5 text-xs"><SharedMoneyDisplay :value="row.resident.debtAmount" /></td>
            <td class="px-4 py-2.5 text-rose-600"><SharedMoneyDisplay :value="row.total.debtAmount" /></td>
            <td class="px-4 py-2.5 text-teal-700"><SharedMoneyDisplay :value="row.total.creditAmount" /></td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- Modal شارژ تکی -->
    <UModal v-model:open="singleModal" title="ثبت شارژ یا بدهی تکی">
      <template #body>
        <div class="space-y-3">
          <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
          <UFormField label="واحد" required>
            <USelect v-model="singleForm.unitId" :items="unitItems" placeholder="انتخاب واحد" class="w-full" />
          </UFormField>
          <div class="grid grid-cols-2 gap-3">
            <UFormField label="نوع مطالبه">
              <USelect v-model="singleForm.chargeType" :items="chargeTypeItems" class="w-full" />
            </UFormField>
            <UFormField label="مسئول پرداخت">
              <USelect v-model="singleForm.responsiblePartyType" :items="roleItems" class="w-full" />
            </UFormField>
          </div>
          <UFormField label="دوره مالی (اختیاری - از تاریخ سررسید محاسبه می‌شود)">
            <USelect v-model="singleForm.fiscalPeriodId" :items="periodItems" placeholder="خودکار" class="w-full" />
          </UFormField>
          <UFormField label="مبلغ" required>
            <SharedMoneyInput v-model="singleForm.amount" />
          </UFormField>
          <UFormField label="تاریخ سررسید" required>
            <SharedJalaliDateInput v-model="singleForm.dueDate" />
          </UFormField>
          <UFormField label="توضیحات">
            <UTextarea v-model="singleForm.description" :rows="2" class="w-full" />
          </UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="singleModal = false">انصراف</UButton>
          <UButton color="primary" :loading="saving" @click="submitSingle">ثبت</UButton>
        </div>
      </template>
    </UModal>

    <!-- Modal شارژ گروهی -->
    <UModal v-model:open="bulkModal" title="ثبت شارژ گروهی برای واحدها">
      <template #body>
        <div class="space-y-4">
          <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
          <div class="grid grid-cols-2 gap-3">
            <UFormField label="مسئول پیش‌فرض">
              <USelect v-model="bulkForm.responsiblePartyType" :items="roleItems" class="w-full" />
            </UFormField>
            <UFormField label="نوع مطالبه">
              <USelect v-model="bulkForm.chargeType" :items="chargeTypeItems" class="w-full" />
            </UFormField>
          </div>
          <UFormField label="تاریخ سررسید" required>
            <SharedJalaliDateInput v-model="bulkForm.dueDate" />
          </UFormField>
          <div class="flex items-end gap-2">
            <UFormField label="مبلغ پیش‌فرض" class="flex-1">
              <SharedMoneyInput v-model="bulkForm.defaultAmount" :show-words="false" />
            </UFormField>
            <UButton color="neutral" variant="outline" @click="applyDefaultToAll">اعمال به همه</UButton>
          </div>
          <div class="max-h-60 space-y-2 overflow-y-auto rounded-xl border border-slate-200 p-3">
            <div v-for="item in bulkForm.items" :key="item.unitId" class="flex items-center gap-3">
              <UCheckbox v-model="item.selected" />
              <span class="w-20 text-sm font-medium">واحد {{ item.unitNumber }}</span>
              <SharedMoneyInput v-model="item.amount" :show-words="false" class="flex-1" :disabled="!item.selected" />
            </div>
          </div>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="bulkModal = false">انصراف</UButton>
          <UButton color="primary" :loading="saving" @click="submitBulk">ثبت گروهی</UButton>
        </div>
      </template>
    </UModal>

    <!-- Modal بستانکاری اولیه -->
    <UModal v-model:open="creditModal" title="ثبت بستانکاری اولیه غیرنقدی">
      <template #body>
        <div class="space-y-3">
          <UAlert color="info" variant="subtle" description="این عملیات نقدی نیست و موجودی صندوق/بانک را تغییر نمی‌دهد." />
          <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
          <UFormField label="واحد" required>
            <USelect v-model="creditForm.unitId" :items="unitItems" class="w-full" />
          </UFormField>
          <UFormField label="نقش بستانکار">
            <USelect v-model="creditForm.payerRole" :items="roleItems" class="w-full" />
          </UFormField>
          <UFormField label="مبلغ بستانکاری" required>
            <SharedMoneyInput v-model="creditForm.amount" />
          </UFormField>
          <UFormField label="تاریخ ثبت" required>
            <SharedJalaliDateInput v-model="creditForm.occurredAt" />
          </UFormField>
          <UFormField label="توضیحات">
            <UTextarea v-model="creditForm.description" :rows="2" class="w-full" />
          </UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="creditModal = false">انصراف</UButton>
          <UButton color="primary" :loading="saving" @click="submitOpeningCredit">ثبت بستانکاری</UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>
