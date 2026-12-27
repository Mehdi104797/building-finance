<script setup>
import { RESPONSIBLE_PARTY_LABELS } from '#shared/constants/index.js'
import { formatCardNumber, detectBankNameByCard } from '#shared/utils/bank-card.js'

const api = useApi()
const route = useRoute()
const activeTab = ref(route.query.tab === 'payees' ? 'payees' : 'units')

const search = ref('')
const unitFilter = ref(route.query.unitId ? String(route.query.unitId) : 'ALL')
const partyFilter = ref('ALL')

const { data: unitsRes } = await useFetch('/api/units', { query: { pageSize: 200 } })
const { data: cardsRes, pending, refresh } = await useFetch('/api/unit-cards', {
  query: computed(() => ({
    unitId: unitFilter.value !== 'ALL' ? unitFilter.value : undefined,
    partyType: partyFilter.value !== 'ALL' ? partyFilter.value : undefined,
    search: search.value || undefined
  }))
})

const units = computed(() => unitsRes.value?.data || [])
const cards = computed(() => cardsRes.value?.data || [])

const unitItems = computed(() =>
  units.value.map((u) => ({
    label: `واحد ${u.unitNumber}${u.ownerName ? ` — ${u.ownerName}` : ''}`,
    value: u.id
  }))
)
const roleItems = Object.entries(RESPONSIBLE_PARTY_LABELS).map(([value, label]) => ({ value, label }))

// گروه‌بندی کارت‌ها به تفکیک هر واحد و جدا بودن کارت‌های مالک و ساکن
const groupedByUnit = computed(() => {
  const map = new Map()
  for (const card of cards.value) {
    if (!map.has(card.unitId)) {
      map.set(card.unitId, {
        unit: card.unit,
        ownerCards: [],
        residentCards: []
      })
    }
    const bucket = map.get(card.unitId)
    if (card.partyType === 'OWNER') bucket.ownerCards.push(card)
    else bucket.residentCards.push(card)
  }
  return Array.from(map.values())
})

const modalOpen = ref(false)
const excelModalOpen = ref(false)
const editingId = ref(null)
const saving = ref(false)
const errorMsg = ref('')

const form = reactive({
  unitId: '',
  partyType: 'OWNER',
  holderName: '',
  cardNumber: '',
  bankName: '',
  iban: '',
  isDefault: false,
  note: ''
})

function openCreate(unitId = '', partyType = 'OWNER') {
  editingId.value = null
  const u = units.value.find((item) => item.id === unitId)
  Object.assign(form, {
    unitId: unitId || (unitFilter.value !== 'ALL' ? unitFilter.value : ''),
    partyType,
    holderName: partyType === 'OWNER' ? (u?.ownerName || '') : (u?.residentName || ''),
    cardNumber: '',
    bankName: '',
    iban: '',
    isDefault: false,
    note: ''
  })
  errorMsg.value = ''
  modalOpen.value = true
}

function openEdit(card) {
  editingId.value = card.id
  Object.assign(form, {
    unitId: card.unitId,
    partyType: card.partyType,
    holderName: card.holderName,
    cardNumber: formatCardNumber(card.cardNumber),
    bankName: card.bankName || '',
    iban: card.iban || '',
    isDefault: Boolean(card.isDefault),
    note: card.note || ''
  })
  errorMsg.value = ''
  modalOpen.value = true
}

watch(() => [form.unitId, form.partyType], ([uId, role]) => {
  if (editingId.value) return
  const u = units.value.find((item) => item.id === uId)
  if (!u) return
  if (!form.holderName) {
    form.holderName = role === 'OWNER' ? (u.ownerName || '') : (u.residentName || '')
  }
})

watch(() => form.cardNumber, (val) => {
  const detected = detectBankNameByCard(val)
  if (detected) form.bankName = detected
})

async function submitCard() {
  saving.value = true
  errorMsg.value = ''
  try {
    if (editingId.value) {
      await api.put(`/api/unit-cards/${editingId.value}`, {
        partyType: form.partyType,
        holderName: form.holderName,
        cardNumber: form.cardNumber,
        bankName: form.bankName || null,
        iban: form.iban || null,
        isDefault: form.isDefault,
        note: form.note || null
      })
    } else {
      await api.post('/api/unit-cards', {
        ...form,
        bankName: form.bankName || null,
        iban: form.iban || null,
        note: form.note || null
      })
    }
    modalOpen.value = false
    await refresh()
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    saving.value = false
  }
}

async function deleteCard(card) {
  errorMsg.value = ''
  try {
    await api.del(`/api/unit-cards/${card.id}`)
    await refresh()
  } catch (err) {
    errorMsg.value = err.message
  }
}
</script>

<template>
  <div class="space-y-5">
    <SharedPageHeader
      title="کارت‌های بانکی"
      description="مدیریت کارت‌های بانکی واحدها (مالک و ساکن) و کارت‌های هزینه و پرسنل (با گزارش کامل پرداختی‌ها)"
    >
      <template #actions>
        <template v-if="activeTab === 'units'">
          <UButton color="neutral" variant="outline" icon="i-lucide-file-spreadsheet" @click="excelModalOpen = true">
            افزودن از اکسل صورت‌حساب
          </UButton>
          <UButton color="primary" icon="i-lucide-plus" @click="openCreate()">
            افزودن کارت بانکی
          </UButton>
        </template>
      </template>
    </SharedPageHeader>

    <div class="flex gap-2 border-b border-slate-200 pb-3">
      <UButton
        :color="activeTab === 'units' ? 'primary' : 'neutral'"
        :variant="activeTab === 'units' ? 'solid' : 'outline'"
        size="sm"
        icon="i-lucide-building-2"
        @click="activeTab = 'units'"
      >
        کارت‌های واحدها (واریزی)
      </UButton>
      <UButton
        :color="activeTab === 'payees' ? 'primary' : 'neutral'"
        :variant="activeTab === 'payees' ? 'solid' : 'outline'"
        size="sm"
        icon="i-lucide-wallet-cards"
        @click="activeTab = 'payees'"
      >
        کارت‌های هزینه و پرسنل
      </UButton>
    </div>

    <UnitCardsExpensePayeesTab v-if="activeTab === 'payees'" />

    <template v-else>

    <UAlert v-if="errorMsg && !modalOpen" color="error" :title="errorMsg" />

    <div class="flex flex-wrap items-center gap-3">
      <UInput v-model="search" icon="i-lucide-search" placeholder="جست‌وجوی شماره کارت، صاحب کارت، بانک یا واحد..." class="w-72" />
      <USelect v-model="unitFilter" :items="[{ label: 'همه واحدها', value: 'ALL' }, ...unitItems]" class="w-56" />
      <USelect v-model="partyFilter" :items="[{ label: 'مالک و ساکن', value: 'ALL' }, ...roleItems]" class="w-36" />
      <UButton icon="i-lucide-refresh-cw" color="neutral" variant="outline" size="sm" :loading="pending" @click="refresh" />
    </div>

    <SharedEmptyState
      v-if="!pending && groupedByUnit.length === 0"
      icon="i-lucide-credit-card"
      title="کارت بانکی برای واحدها ثبت نشده است"
      description="برای هر واحد می‌توانید چندین کارت بانکی به صورت جداگانه برای مالک و ساکن تعریف کنید."
    >
      <template #action>
        <div class="flex flex-wrap justify-center gap-2">
          <UButton color="neutral" variant="outline" icon="i-lucide-file-spreadsheet" @click="excelModalOpen = true">
            افزودن از اکسل صورت‌حساب
          </UButton>
          <UButton icon="i-lucide-plus" @click="openCreate()">ثبت اولین کارت بانکی</UButton>
        </div>
      </template>
    </SharedEmptyState>

    <div v-else class="space-y-4">
      <div v-for="group in groupedByUnit" :key="group.unit.id" class="rounded-2xl border border-slate-200 bg-white p-5">
        <div class="mb-4 flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 class="text-base font-bold text-slate-900">واحد {{ group.unit.unitNumber }}</h3>
            <p class="text-xs text-slate-700">
              مالک: {{ group.unit.ownerName || '—' }} {{ group.unit.ownerPhone ? `(${group.unit.ownerPhone})` : '' }}
              •
              ساکن: {{ group.unit.residentName || '—' }} {{ group.unit.residentPhone ? `(${group.unit.residentPhone})` : '' }}
            </p>
          </div>
          <div class="flex gap-2">
            <UButton size="xs" color="neutral" variant="outline" icon="i-lucide-plus" @click="openCreate(group.unit.id, 'OWNER')">
              کارت مالک
            </UButton>
            <UButton size="xs" color="neutral" variant="outline" icon="i-lucide-plus" @click="openCreate(group.unit.id, 'RESIDENT')">
              کارت ساکن
            </UButton>
          </div>
        </div>

        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
          <!-- کارت‌های مالک -->
          <div class="space-y-2">
            <div class="flex items-center gap-1.5 text-xs font-bold text-teal-800">
              <UIcon name="i-lucide-key-round" class="h-3.5 w-3.5" />
              <span>کارت‌های مالک ({{ group.ownerCards.length }})</span>
            </div>
            <div v-if="group.ownerCards.length === 0" class="rounded-xl border border-dashed border-slate-200 p-3 text-center text-xs text-slate-600">
              کارتی برای مالک ثبت نشده است
            </div>
            <div
              v-for="card in group.ownerCards"
              :key="card.id"
              class="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5"
            >
              <div class="space-y-0.5">
                <div class="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <span>{{ card.holderName }}</span>
                  <UBadge v-if="card.isDefault" size="xs" color="primary" variant="subtle">پیش‌فرض</UBadge>
                </div>
                <div class="font-mono text-sm font-bold tracking-wider text-teal-800" dir="ltr">
                  {{ formatCardNumber(card.cardNumber) }}
                </div>
                <div class="text-[11px] text-slate-700">
                  {{ card.bankName || 'نام بانک نامشخص' }}
                  <span v-if="card.iban" dir="ltr"> • {{ card.iban }}</span>
                </div>
              </div>
              <div class="flex items-center gap-1">
                <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-pencil" @click="openEdit(card)" />
                <UButton size="xs" color="error" variant="ghost" icon="i-lucide-trash-2" @click="deleteCard(card)" />
              </div>
            </div>
          </div>

          <!-- کارت‌های ساکن -->
          <div class="space-y-2">
            <div class="flex items-center gap-1.5 text-xs font-bold text-slate-700">
              <UIcon name="i-lucide-home" class="h-3.5 w-3.5" />
              <span>کارت‌های ساکن ({{ group.residentCards.length }})</span>
            </div>
            <div v-if="group.residentCards.length === 0" class="rounded-xl border border-dashed border-slate-200 p-3 text-center text-xs text-slate-600">
              کارتی برای ساکن ثبت نشده است
            </div>
            <div
              v-for="card in group.residentCards"
              :key="card.id"
              class="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3.5 py-2.5"
            >
              <div class="space-y-0.5">
                <div class="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <span>{{ card.holderName }}</span>
                  <UBadge v-if="card.isDefault" size="xs" color="primary" variant="subtle">پیش‌فرض</UBadge>
                </div>
                <div class="font-mono text-sm font-bold tracking-wider text-slate-800" dir="ltr">
                  {{ formatCardNumber(card.cardNumber) }}
                </div>
                <div class="text-[11px] text-slate-700">
                  {{ card.bankName || 'نام بانک نامشخص' }}
                  <span v-if="card.iban" dir="ltr"> • {{ card.iban }}</span>
                </div>
              </div>
              <div class="flex items-center gap-1">
                <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-pencil" @click="openEdit(card)" />
                <UButton size="xs" color="error" variant="ghost" icon="i-lucide-trash-2" @click="deleteCard(card)" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    </template>

    <UModal v-model:open="modalOpen" :title="editingId ? 'ویرایش کارت بانکی' : 'افزودن کارت بانکی جدید'">
      <template #body>
        <div class="space-y-3">
          <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
          <div class="grid grid-cols-2 gap-3">
            <UFormField label="واحد" required>
              <USelectMenu
                v-model="form.unitId"
                :items="unitItems"
                value-key="value"
                label-key="label"
                :disabled="Boolean(editingId)"
                placeholder="جست‌وجوی واحد (مثلاً 1)..."
                :search-input="{ placeholder: 'شماره واحد یا نام مالک...' }"
                class="w-full"
              />
            </UFormField>
            <UFormField label="متعلق به" required>
              <USelect v-model="form.partyType" :items="roleItems" class="w-full" />
            </UFormField>
          </div>
          <UFormField label="نام صاحب کارت" required>
            <UInput v-model="form.holderName" class="w-full" />
          </UFormField>
          <UFormField label="شماره کارت ۱۶ رقمی" required>
            <UInput v-model="form.cardNumber" dir="ltr" placeholder="6037-9975-XXXX-XXXX" class="w-full" />
          </UFormField>
          <div class="grid grid-cols-2 gap-3">
            <UFormField label="نام بانک">
              <UInput v-model="form.bankName" placeholder="تشخیص خودکار" class="w-full" />
            </UFormField>
            <UFormField label="شماره شبا (اختیاری)">
              <UInput v-model="form.iban" dir="ltr" placeholder="IR..." class="w-full" />
            </UFormField>
          </div>
          <UCheckbox v-model="form.isDefault" label="به عنوان کارت پیش‌فرض این نقش ثبت شود" />
          <UFormField label="توضیحات">
            <UTextarea v-model="form.note" :rows="2" class="w-full" />
          </UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="modalOpen = false">انصراف</UButton>
          <UButton color="primary" :loading="saving" @click="submitCard">
            {{ editingId ? 'ذخیره تغییرات' : 'ثبت کارت' }}
          </UButton>
        </div>
      </template>
    </UModal>

    <UnitCardsBankExcelImportModal v-model="excelModalOpen" :units="units" @imported="refresh" />
  </div>
</template>
