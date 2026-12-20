<script setup>
import {
  UNIT_STATUS_LABELS,
  RESPONSIBLE_PARTY_LABELS,
  CHARGE_TYPE_LABELS,
  TRANSACTION_STATUS_LABELS
} from '#shared/constants/index.js'
import { formatJalali } from '#shared/utils/jalali.js'
import { formatCardNumber, detectBankNameByCard } from '#shared/utils/bank-card.js'

const route = useRoute()
const api = useApi()
const id = computed(() => route.params.id)

const { data, refresh } = await useFetch(() => `/api/units/${id.value}`)
const detail = computed(() => data.value?.data || null)

const ownerCards = computed(() => (detail.value?.unit?.bankCards || []).filter((c) => c.partyType === 'OWNER'))
const residentCards = computed(() => (detail.value?.unit?.bankCards || []).filter((c) => c.partyType === 'RESIDENT'))

const statusItems = Object.entries(UNIT_STATUS_LABELS).map(([value, label]) => ({ value, label }))
const roleItems = Object.entries(RESPONSIBLE_PARTY_LABELS).map(([value, label]) => ({ value, label }))

const editModal = ref(false)
const savingEdit = ref(false)
const editError = ref('')
const editForm = reactive({
  floor: 1,
  areaSqm: '',
  parkingCount: 0,
  storageCount: 0,
  status: 'ACTIVE',
  ownerName: '',
  ownerPhone: '',
  residentName: '',
  residentPhone: '',
  description: ''
})

function openEditModal() {
  const u = detail.value?.unit
  if (!u) return
  Object.assign(editForm, {
    floor: u.floor,
    areaSqm: u.areaSqm || '',
    parkingCount: u.parkingCount || 0,
    storageCount: u.storageCount || 0,
    status: u.status,
    ownerName: u.ownerName || '',
    ownerPhone: u.ownerPhone || '',
    residentName: u.residentName || '',
    residentPhone: u.residentPhone || '',
    description: u.description || ''
  })
  editError.value = ''
  editModal.value = true
}

async function saveUnit() {
  savingEdit.value = true
  editError.value = ''
  try {
    await api.put(`/api/units/${id.value}`, {
      ...editForm,
      areaSqm: editForm.areaSqm ? Number(editForm.areaSqm) : null,
      ownerName: editForm.ownerName || null,
      ownerPhone: editForm.ownerPhone || null,
      residentName: editForm.residentName || null,
      residentPhone: editForm.residentPhone || null
    })
    editModal.value = false
    await refresh()
  } catch (err) {
    editError.value = err.message
  } finally {
    savingEdit.value = false
  }
}

const cardModal = ref(false)
const savingCard = ref(false)
const cardError = ref('')
const cardForm = reactive({
  partyType: 'OWNER',
  holderName: '',
  cardNumber: '',
  bankName: '',
  iban: '',
  isDefault: false,
  note: ''
})

function openAddCard(partyType) {
  const u = detail.value?.unit
  Object.assign(cardForm, {
    partyType,
    holderName: partyType === 'OWNER' ? (u?.ownerName || '') : (u?.residentName || ''),
    cardNumber: '',
    bankName: '',
    iban: '',
    isDefault: false,
    note: ''
  })
  cardError.value = ''
  cardModal.value = true
}

watch(() => cardForm.cardNumber, (val) => {
  const detected = detectBankNameByCard(val)
  if (detected && !cardForm.bankName) cardForm.bankName = detected
})

async function saveCard() {
  savingCard.value = true
  cardError.value = ''
  try {
    await api.post('/api/unit-cards', { ...cardForm, unitId: id.value })
    cardModal.value = false
    await refresh()
  } catch (err) {
    cardError.value = err.message
  } finally {
    savingCard.value = false
  }
}

async function deleteCard(cardId) {
  await api.del(`/api/unit-cards/${cardId}`)
  await refresh()
}
</script>

<template>
  <div v-if="detail" class="space-y-6">
    <SharedPageHeader
      :title="`واحد ${detail.unit.unitNumber}`"
      :description="`طبقه ${detail.unit.floor} — پارکینگ: ${detail.unit.parkingCount} | انباری: ${detail.unit.storageCount}`"
    >
      <template #actions>
        <UButton to="/units" color="neutral" variant="outline" icon="i-lucide-arrow-right">بازگشت</UButton>
        <UButton color="primary" icon="i-lucide-pencil" @click="openEditModal">ویرایش واحد و تماس</UButton>
      </template>
    </SharedPageHeader>

    <!-- مشخصات مستقیم مالک و ساکن -->
    <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div class="rounded-2xl border border-slate-200 bg-white p-5">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-bold text-slate-900">مشخصات مالک</h3>
          <UButton size="xs" color="neutral" variant="outline" icon="i-lucide-credit-card" @click="openAddCard('OWNER')">
            افزودن کارت مالک
          </UButton>
        </div>
        <div class="mt-3 text-sm">
          <div class="font-semibold text-slate-900">{{ detail.unit.ownerName || 'ثبت‌نشده' }}</div>
          <div class="mt-0.5 tabular-nums text-xs text-slate-500" dir="ltr">{{ detail.unit.ownerPhone || '—' }}</div>
        </div>
        <div class="mt-4 space-y-2">
          <div v-if="ownerCards.length === 0" class="text-xs text-slate-400">کارتی برای مالک ثبت نشده است.</div>
          <div v-for="c in ownerCards" :key="c.id" class="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
            <div>
              <div class="font-semibold text-slate-800">{{ c.holderName }} <span v-if="c.bankName" class="text-slate-500">({{ c.bankName }})</span></div>
              <div class="tabular-nums text-teal-800" dir="ltr">{{ formatCardNumber(c.cardNumber) }}</div>
            </div>
            <UButton size="xs" color="error" variant="ghost" icon="i-lucide-trash-2" @click="deleteCard(c.id)" />
          </div>
        </div>
      </div>

      <div class="rounded-2xl border border-slate-200 bg-white p-5">
        <div class="flex items-center justify-between">
          <h3 class="text-sm font-bold text-slate-900">مشخصات ساکن</h3>
          <UButton size="xs" color="neutral" variant="outline" icon="i-lucide-credit-card" @click="openAddCard('RESIDENT')">
            افزودن کارت ساکن
          </UButton>
        </div>
        <div class="mt-3 text-sm">
          <div class="font-semibold text-slate-900">{{ detail.unit.residentName || 'ثبت‌نشده' }}</div>
          <div class="mt-0.5 tabular-nums text-xs text-slate-500" dir="ltr">{{ detail.unit.residentPhone || '—' }}</div>
        </div>
        <div class="mt-4 space-y-2">
          <div v-if="residentCards.length === 0" class="text-xs text-slate-400">کارتی برای ساکن ثبت نشده است.</div>
          <div v-for="c in residentCards" :key="c.id" class="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2 text-xs">
            <div>
              <div class="font-semibold text-slate-800">{{ c.holderName }} <span v-if="c.bankName" class="text-slate-500">({{ c.bankName }})</span></div>
              <div class="tabular-nums text-teal-800" dir="ltr">{{ formatCardNumber(c.cardNumber) }}</div>
            </div>
            <UButton size="xs" color="error" variant="ghost" icon="i-lucide-trash-2" @click="deleteCard(c.id)" />
          </div>
        </div>
      </div>
    </div>

    <!-- خلاصه مالی تفکیک‌شده -->
    <div class="grid grid-cols-1 gap-4 md:grid-cols-3">
      <div class="rounded-2xl border border-slate-200 bg-white p-4">
        <div class="text-xs text-slate-500">مانده کل واحد</div>
        <div class="mt-2 text-lg font-bold">
          <span v-if="BigInt(detail.balance.total.debtAmount) > 0n" class="text-rose-600">
            بدهکار <SharedMoneyDisplay :value="detail.balance.total.debtAmount" />
          </span>
          <span v-else-if="BigInt(detail.balance.total.creditAmount) > 0n" class="text-teal-700">
            بستانکار <SharedMoneyDisplay :value="detail.balance.total.creditAmount" />
          </span>
          <span v-else class="text-slate-600">تسویه</span>
        </div>
      </div>
      <div class="rounded-2xl border border-slate-200 bg-white p-4">
        <div class="text-xs text-slate-500">بدهی / بستانکاری مالک</div>
        <div class="mt-2 text-sm font-semibold">
          بدهی: <SharedMoneyDisplay :value="detail.balance.owner.debtAmount" /> |
          بستانکاری: <SharedMoneyDisplay :value="detail.balance.owner.creditAmount" />
        </div>
      </div>
      <div class="rounded-2xl border border-slate-200 bg-white p-4">
        <div class="text-xs text-slate-500">بدهی / بستانکاری ساکن</div>
        <div class="mt-2 text-sm font-semibold">
          بدهی: <SharedMoneyDisplay :value="detail.balance.resident.debtAmount" /> |
          بستانکاری: <SharedMoneyDisplay :value="detail.balance.resident.creditAmount" />
        </div>
      </div>
    </div>

    <!-- شارژها و مطالبات -->
    <div class="rounded-2xl border border-slate-200 bg-white p-5">
      <h3 class="mb-3 text-sm font-bold text-slate-900">شارژها و بدهی‌های واحد</h3>
      <SharedEmptyState v-if="!detail.charges?.length" title="شارژی ثبت نشده است" />
      <table v-else class="w-full text-right text-sm">
        <thead>
          <tr class="border-b border-slate-200 text-xs text-slate-500">
            <th class="pb-2">دوره</th>
            <th class="pb-2">نوع</th>
            <th class="pb-2">مسئول</th>
            <th class="pb-2">مبلغ</th>
            <th class="pb-2">مانده</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="c in detail.charges" :key="c.id">
            <td class="py-2">{{ c.fiscalPeriod.title }}</td>
            <td class="py-2 text-xs">{{ CHARGE_TYPE_LABELS[c.chargeType] }}</td>
            <td class="py-2 text-xs">{{ RESPONSIBLE_PARTY_LABELS[c.responsiblePartyType] }}</td>
            <td class="py-2"><SharedMoneyDisplay :value="c.amount" /></td>
            <td class="py-2 font-semibold text-rose-600"><SharedMoneyDisplay :value="c.remainingAmount" /></td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- تراکنش‌ها -->
    <div class="rounded-2xl border border-slate-200 bg-white p-5">
      <h3 class="mb-3 text-sm font-bold text-slate-900">تاریخچه تراکنش‌های واحد</h3>
      <SharedEmptyState v-if="!detail.transactions?.length" title="تراکنشی ثبت نشده است" />
      <table v-else class="w-full text-right text-sm">
        <thead>
          <tr class="border-b border-slate-200 text-xs text-slate-500">
            <th class="pb-2">شماره</th>
            <th class="pb-2">عنوان</th>
            <th class="pb-2">تاریخ</th>
            <th class="pb-2">وضعیت</th>
            <th class="pb-2 text-left">مبلغ</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="t in detail.transactions" :key="t.id">
            <td class="py-2 text-xs tabular-nums">{{ t.transactionNumber }}</td>
            <td class="py-2">{{ t.title }}</td>
            <td class="py-2 text-xs tabular-nums">{{ formatJalali(t.occurredAt) }}</td>
            <td class="py-2 text-xs">{{ TRANSACTION_STATUS_LABELS[t.status] }}</td>
            <td class="py-2 text-left"><SharedMoneyDisplay :value="t.amount" /></td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- ویرایش واحد -->
    <UModal v-model:open="editModal" title="ویرایش مشخصات واحد، مالک و ساکن">
      <template #body>
        <div class="space-y-3">
          <UAlert v-if="editError" color="error" :title="editError" />
          <div class="grid grid-cols-2 gap-3">
            <UFormField label="طبقه"><UInput v-model.number="editForm.floor" type="number" class="w-full" /></UFormField>
            <UFormField label="وضعیت"><USelect v-model="editForm.status" :items="statusItems" class="w-full" /></UFormField>
            <UFormField label="نام مالک"><UInput v-model="editForm.ownerName" class="w-full" /></UFormField>
            <UFormField label="موبایل مالک"><UInput v-model="editForm.ownerPhone" dir="ltr" class="w-full" /></UFormField>
            <UFormField label="نام ساکن"><UInput v-model="editForm.residentName" class="w-full" /></UFormField>
            <UFormField label="موبایل ساکن"><UInput v-model="editForm.residentPhone" dir="ltr" class="w-full" /></UFormField>
            <UFormField label="پارکینگ"><UInput v-model.number="editForm.parkingCount" type="number" min="0" class="w-full" /></UFormField>
            <UFormField label="متراژ"><UInput v-model="editForm.areaSqm" type="number" step="0.01" class="w-full" /></UFormField>
          </div>
          <UFormField label="توضیحات"><UTextarea v-model="editForm.description" :rows="2" class="w-full" /></UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="editModal = false">انصراف</UButton>
          <UButton color="primary" :loading="savingEdit" @click="saveUnit">ذخیره تغییرات</UButton>
        </div>
      </template>
    </UModal>

    <!-- افزودن کارت بانکی -->
    <UModal v-model:open="cardModal" title="افزودن کارت بانکی برای واحد">
      <template #body>
        <div class="space-y-3">
          <UAlert v-if="cardError" color="error" :title="cardError" />
          <UFormField label="متعلق به" required>
            <USelect v-model="cardForm.partyType" :items="roleItems" class="w-full" />
          </UFormField>
          <UFormField label="نام صاحب کارت" required>
            <UInput v-model="cardForm.holderName" class="w-full" />
          </UFormField>
          <UFormField label="شماره کارت ۱۶ رقمی" required>
            <UInput v-model="cardForm.cardNumber" dir="ltr" placeholder="6037-9975-...." class="w-full" />
          </UFormField>
          <UFormField label="نام بانک">
            <UInput v-model="cardForm.bankName" placeholder="تشخیص خودکار از پیش‌شماره" class="w-full" />
          </UFormField>
          <UFormField label="شماره شبا (اختیاری)">
            <UInput v-model="cardForm.iban" dir="ltr" placeholder="IR..." class="w-full" />
          </UFormField>
          <UCheckbox v-model="cardForm.isDefault" label="به عنوان کارت پیش‌فرض ثبت شود" />
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="cardModal = false">انصراف</UButton>
          <UButton color="primary" :loading="savingCard" @click="saveCard">ثبت کارت</UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>
