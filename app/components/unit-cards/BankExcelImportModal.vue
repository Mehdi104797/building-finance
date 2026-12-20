<script setup>
import { RESPONSIBLE_PARTY_LABELS } from '#shared/constants/index.js'
import { formatCardNumber } from '#shared/utils/bank-card.js'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  units: { type: Array, default: () => [] }
})

const emit = defineEmits(['update:modelValue', 'imported'])
const api = useApi()

const isOpen = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v)
})

const step = ref('upload') // upload | preview | done
const selectedFile = ref(null)
const loadingPreview = ref(false)
const saving = ref(false)
const errorMsg = ref('')

const preview = ref(null)
const items = ref([])
const onlyNew = ref(true)
const hideSharedGateway = ref(true)
const commitResult = ref(null)

const unitItems = computed(() =>
  props.units.map((u) => ({
    label: `واحد ${u.unitNumber}${u.ownerName ? ` — ${u.ownerName}` : ''}`,
    value: u.id
  }))
)
const roleItems = Object.entries(RESPONSIBLE_PARTY_LABELS).map(([value, label]) => ({ value, label }))

function resetState() {
  step.value = 'upload'
  selectedFile.value = null
  loadingPreview.value = false
  saving.value = false
  errorMsg.value = ''
  preview.value = null
  items.value = []
  onlyNew.value = true
  hideSharedGateway.value = true
  commitResult.value = null
}

watch(isOpen, (open) => {
  if (open && step.value === 'done') resetState()
})

function onFileChange(e) {
  errorMsg.value = ''
  selectedFile.value = e?.target?.files?.[0] || null
}

async function analyzeFile() {
  if (!selectedFile.value) {
    errorMsg.value = 'ابتدا فایل Excel صورت‌حساب بانک (.xlsx) را انتخاب کنید.'
    return
  }
  loadingPreview.value = true
  errorMsg.value = ''
  try {
    const fd = new FormData()
    fd.append('file', selectedFile.value)
    const res = await api.post('/api/unit-cards/import/preview', fd)
    preview.value = res.data
    items.value = (res.data.items || []).map((i) => ({ ...i }))
    step.value = 'preview'
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    loadingPreview.value = false
  }
}

const filteredItems = computed(() =>
  items.value.filter((i) => {
    if (onlyNew.value && i.alreadyRegistered) return false
    if (hideSharedGateway.value && i.isSharedGateway) return false
    return true
  })
)

const selectedItems = computed(() =>
  items.value.filter((i) => i.selected && !i.alreadyRegistered && i.unitId)
)

function onUnitSelect(item, unitId) {
  const cleanId = !unitId || unitId === 'NONE' ? '' : unitId
  item.unitId = cleanId
  if (cleanId) {
    item.selected = true
    const u = props.units.find((x) => x.id === cleanId)
    if (u && !item.holderName) {
      item.holderName = item.partyType === 'OWNER' ? (u.ownerName || '') : (u.residentName || '')
    }
  } else {
    item.selected = false
  }
}

function onRoleChange(item, role) {
  item.partyType = role
  if (item.unitId) {
    const u = props.units.find((x) => x.id === item.unitId)
    if (u) {
      item.holderName = role === 'OWNER' ? (u.ownerName || '') : (u.residentName || '')
    }
  }
}

async function confirmAndSave() {
  const chosen = selectedItems.value
  if (chosen.length === 0) {
    errorMsg.value = 'حداقل برای یک کارت/شبا واحد انتخاب کنید.'
    return
  }
  saving.value = true
  errorMsg.value = ''
  try {
    const res = await api.post('/api/unit-cards/import/commit', {
      items: chosen.map((i) => ({
        unitId: i.unitId,
        partyType: i.partyType,
        identifierType: i.identifierType,
        cardNumber: i.cardNumber || '',
        iban: i.iban || '',
        bankName: i.bankName || '',
        holderName: i.holderName || ''
      }))
    })
    commitResult.value = res.data
    step.value = 'done'
    emit('imported', res.data)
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
    :title="step === 'upload' ? 'استخراج کارت و شبای واحدها از اکسل صورت‌حساب' : (step === 'preview' ? 'تعیین واحد برای کارت‌ها و شباهای استخراج‌شده' : 'نتیجه ذخیره کارت‌های بانکی')"
    :ui="{ content: step === 'preview' ? 'sm:max-w-5xl' : 'sm:max-w-xl' }"
  >
    <template #body>
      <!-- مرحله ۱: آپلود -->
      <div v-if="step === 'upload'" class="space-y-4">
        <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
        <div class="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <UIcon name="i-lucide-credit-card" class="mx-auto h-10 w-10 text-teal-700" />
          <p class="mt-2 text-sm font-semibold text-slate-800">فایل Excel صورت‌حساب بانکی (.xlsx) را انتخاب کنید</p>
          <p class="mt-1 text-xs text-slate-500">
            شماره کارت‌های مبدأ (۱۶ رقمی)، شماره حساب‌های سپرده و شماره شباهای واریزکننده‌ها به صورت خودکار استخراج و یکتاسازی می‌شوند.
          </p>
          <input
            type="file"
            accept=".xlsx"
            class="mx-auto mt-4 block text-xs text-slate-600"
            @change="onFileChange"
          >
          <p v-if="selectedFile" class="mt-2 text-xs font-medium text-teal-700">
            فایل انتخاب‌شده: {{ selectedFile.name }}
          </p>
        </div>
        <p class="text-xs text-slate-500">
          کارت‌هایی که قبلاً در این بخش ذخیره شده باشند در آپلودهای بعدی به صورت خودکار تشخیص داده شده و مخفی می‌شوند.
        </p>
      </div>

      <!-- مرحله ۲: پیش‌نمایش و انتساب -->
      <div v-else-if="step === 'preview' && preview" class="space-y-4">
        <UAlert v-if="errorMsg" color="error" :title="errorMsg" />

        <div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
            <div class="text-[11px] text-slate-500">کل شماره‌های یکتا</div>
            <div class="mt-1 text-lg font-bold tabular-nums">{{ preview.summary.uniqueIdentifiers }}</div>
          </div>
          <div class="rounded-xl border border-teal-200 bg-teal-50 p-3 text-center">
            <div class="text-[11px] text-teal-700">جدید (ثبت‌نشده)</div>
            <div class="mt-1 text-lg font-bold tabular-nums text-teal-800">{{ preview.summary.newIdentifiersCount }}</div>
          </div>
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
            <div class="text-[11px] text-slate-500">قبلاً ثبت‌شده (مخفی)</div>
            <div class="mt-1 text-lg font-bold tabular-nums text-slate-500">{{ preview.summary.alreadyRegisteredCount }}</div>
          </div>
          <div class="rounded-xl border border-amber-200 bg-amber-50 p-3 text-center">
            <div class="text-[11px] text-amber-700">درگاه مشترک</div>
            <div class="mt-1 text-lg font-bold tabular-nums text-amber-800">{{ preview.summary.sharedGatewayCount }}</div>
          </div>
        </div>

        <div class="flex flex-wrap items-center gap-4 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
          <UCheckbox v-model="onlyNew" label="فقط کارت‌ها/شباهای جدید (ثبت‌نشده)" />
          <UCheckbox v-model="hideSharedGateway" label="مخفی کردن درگاه مشترک (مکعب هوشمند)" />
        </div>

        <SharedEmptyState
          v-if="filteredItems.length === 0"
          icon="i-lucide-check-circle-2"
          title="شماره کارت یا شبای جدیدی باقی نمانده است"
          description="تمام شماره‌های واریزکننده این فایل قبلاً به واحدها متصل شده‌اند."
        />

        <div v-else class="max-h-80 overflow-auto rounded-xl border border-slate-200">
          <table class="w-full text-right text-xs">
            <thead class="sticky top-0 bg-slate-100 text-slate-600">
              <tr>
                <th class="px-2 py-2.5">انتخاب</th>
                <th class="px-3 py-2.5">شماره کارت / سپرده / شبا</th>
                <th class="px-2 py-2.5">تاریخ واریز / مبلغ</th>
                <th class="px-2 py-2.5">واحد (قابل جست‌وجو)</th>
                <th class="px-2 py-2.5">مالک / ساکن</th>
                <th class="px-2 py-2.5">نام صاحب کارت</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 bg-white">
              <tr
                v-for="item in filteredItems"
                :key="item.key"
                :class="item.alreadyRegistered ? 'bg-slate-50 opacity-60' : (item.isSharedGateway ? 'bg-amber-50/40' : '')"
              >
                <td class="px-2 py-2">
                  <UCheckbox v-model="item.selected" :disabled="item.alreadyRegistered || !item.unitId" />
                </td>
                <td class="px-3 py-2">
                  <div class="font-mono text-xs font-bold text-slate-900" dir="ltr">
                    {{ item.identifierType === 'CARD' ? formatCardNumber(item.cardNumber) : (item.cardNumber || item.iban) }}
                  </div>
                  <div class="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500">
                    <UBadge size="xs" color="neutral" variant="subtle">
                      {{ item.identifierType === 'CARD' ? 'کارت' : (item.identifierType === 'ACCOUNT' ? 'حساب سپرده' : 'شبا') }}
                    </UBadge>
                    <span v-if="item.bankName">{{ item.bankName }}</span>
                    <span v-if="item.isSharedGateway" class="text-amber-700 font-semibold">درگاه مشترک</span>
                    <span v-if="item.alreadyRegistered" class="text-teal-700 font-semibold">
                      ثبت‌شده برای واحد {{ item.registeredUnitNumber }}
                    </span>
                  </div>
                </td>
                <td class="px-2 py-2 whitespace-nowrap align-top">
                  <div class="font-semibold tabular-nums">{{ item.txCount }} واریز • <span class="text-teal-700"><SharedMoneyDisplay :value="item.totalAmount" /></span></div>
                  <div class="mt-1 space-y-0.5">
                    <div
                      v-for="(dep, idx) in (item.deposits || []).slice(0, 3)"
                      :key="idx"
                      class="flex items-center gap-1.5 text-[10px] text-slate-600"
                    >
                      <span class="font-mono font-semibold text-slate-800" dir="ltr">{{ dep.dateTimeText || '—' }}</span>
                      <span>•</span>
                      <SharedMoneyDisplay :value="dep.amount" />
                    </div>
                    <div v-if="(item.deposits || []).length > 3" class="text-[10px] text-slate-400">
                      + {{ item.deposits.length - 3 }} واریز دیگر
                    </div>
                  </div>
                </td>
                <td class="px-2 py-2 min-w-52 align-top">
                  <USelectMenu
                    :model-value="item.unitId || undefined"
                    :items="unitItems"
                    value-key="value"
                    label-key="label"
                    placeholder="جست‌وجوی واحد (مثلاً 1)..."
                    :search-input="{ placeholder: 'شماره واحد یا نام مالک...' }"
                    size="xs"
                    class="w-full"
                    :disabled="item.alreadyRegistered"
                    @update:model-value="(val) => onUnitSelect(item, val)"
                  />
                </td>
                <td class="px-2 py-2 w-28">
                  <USelect
                    :model-value="item.partyType"
                    :items="roleItems"
                    size="xs"
                    :disabled="item.alreadyRegistered"
                    @update:model-value="(val) => onRoleChange(item, val)"
                  />
                </td>
                <td class="px-2 py-2 min-w-36">
                  <UInput
                    v-model="item.holderName"
                    size="xs"
                    placeholder="خودکار از واحد"
                    :disabled="item.alreadyRegistered"
                    class="w-full"
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- مرحله ۳: نتیجه -->
      <div v-else-if="step === 'done' && commitResult" class="space-y-4 text-center">
        <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-teal-100 text-teal-700">
          <UIcon name="i-lucide-check-circle-2" class="h-7 w-7" />
        </div>
        <h3 class="text-base font-bold text-slate-900">کارت‌های بانکی با موفقیت ذخیره شدند</h3>
        <div class="grid grid-cols-2 gap-3 text-xs">
          <div class="rounded-xl bg-teal-50 p-3">
            <div class="text-teal-700">کارت/شبای جدید ثبت‌شده</div>
            <div class="mt-1 text-lg font-bold text-teal-900">{{ commitResult.createdCount }}</div>
          </div>
          <div class="rounded-xl bg-slate-50 p-3">
            <div class="text-slate-600">تکراری ردشده</div>
            <div class="mt-1 text-lg font-bold text-slate-900">{{ commitResult.skippedCount }}</div>
          </div>
        </div>
      </div>
    </template>

    <template #footer>
      <div class="flex w-full items-center justify-between gap-2">
        <div>
          <UButton v-if="step === 'preview'" color="neutral" variant="ghost" @click="resetState">
            انتخاب فایل دیگر
          </UButton>
        </div>
        <div class="flex gap-2">
          <UButton color="neutral" variant="outline" @click="isOpen = false">
            {{ step === 'done' ? 'بستن' : 'انصراف' }}
          </UButton>
          <UButton
            v-if="step === 'upload'"
            color="primary"
            icon="i-lucide-scan-search"
            :loading="loadingPreview"
            @click="analyzeFile"
          >
            استخراج کارت‌ها و شباها
          </UButton>
          <UButton
            v-else-if="step === 'preview'"
            color="primary"
            icon="i-lucide-check"
            :loading="saving"
            :disabled="selectedItems.length === 0"
            @click="confirmAndSave"
          >
            تأیید و ذخیره {{ selectedItems.length }} مورد
          </UButton>
        </div>
      </div>
    </template>
  </UModal>
</template>
