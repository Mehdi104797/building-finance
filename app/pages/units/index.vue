<script setup>
import { UNIT_STATUS_LABELS } from '#shared/constants/index.js'

const api = useApi()
const search = ref('')
const modalOpen = ref(false)
const importModalOpen = ref(false)
const submitting = ref(false)
const errorMsg = ref('')

const { data, pending, refresh } = await useFetch('/api/units', {
  query: computed(() => ({ search: search.value || undefined, pageSize: 200 }))
})

const units = computed(() => data.value?.data || [])

const form = reactive({
  unitNumber: '',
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

const statusItems = Object.entries(UNIT_STATUS_LABELS).map(([value, label]) => ({ value, label }))

function resetForm() {
  Object.assign(form, {
    unitNumber: '',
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
  errorMsg.value = ''
}

async function createUnit() {
  submitting.value = true
  errorMsg.value = ''
  try {
    await api.post('/api/units', {
      ...form,
      areaSqm: form.areaSqm ? Number(form.areaSqm) : null,
      ownerName: form.ownerName || null,
      ownerPhone: form.ownerPhone || null,
      residentName: form.residentName || null,
      residentPhone: form.residentPhone || null
    })
    modalOpen.value = false
    resetForm()
    await refresh()
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    submitting.value = false
  }
}

function getOwnerDisplay(unit) {
  const name = unit.ownerName || unit.parties?.find((p) => p.role === 'OWNER')?.person?.fullName || ''
  const phone = unit.ownerPhone || unit.parties?.find((p) => p.role === 'OWNER')?.person?.phone || ''
  return { name, phone }
}

function getResidentDisplay(unit) {
  const party = unit.parties?.find((p) => p.role === 'RESIDENT' || p.role === 'TENANT')
  const name = unit.residentName || party?.person?.fullName || ''
  const phone = unit.residentPhone || party?.person?.phone || ''
  return { name, phone }
}
</script>

<template>
  <div class="space-y-5">
    <SharedPageHeader title="مدیریت واحدها" description="اطلاعات واحدها، مالک، ساکن، شماره تماس و مانده حساب هر واحد">
      <template #actions>
        <UButton icon="i-lucide-file-spreadsheet" color="neutral" variant="outline" @click="importModalOpen = true">
          ورود از Excel
        </UButton>
        <UButton icon="i-lucide-plus" color="primary" @click="resetForm(); modalOpen = true">
          افزودن واحد
        </UButton>
      </template>
    </SharedPageHeader>

    <div class="flex items-center gap-3">
      <UInput
        v-model="search"
        icon="i-lucide-search"
        placeholder="جست‌وجوی واحد، نام مالک/ساکن یا شماره تماس..."
        class="w-full max-w-md"
      />
      <UButton icon="i-lucide-refresh-cw" color="neutral" variant="outline" :loading="pending" @click="refresh" />
    </div>

    <SharedEmptyState
      v-if="!pending && units.length === 0"
      icon="i-lucide-building-2"
      title="واحدی ثبت نشده است"
      description="اولین واحد ساختمان را اضافه کنید یا تمام واحدها را از فایل Excel وارد نمایید."
    >
      <template #action>
        <div class="flex flex-wrap justify-center gap-2">
          <UButton icon="i-lucide-file-spreadsheet" color="neutral" variant="outline" @click="importModalOpen = true">
            ورود از Excel
          </UButton>
          <UButton icon="i-lucide-plus" @click="modalOpen = true">افزودن اولین واحد</UButton>
        </div>
      </template>
    </SharedEmptyState>

    <div v-else class="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <table class="w-full text-right text-sm">
        <thead>
          <tr class="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
            <th class="px-4 py-3 font-semibold">واحد</th>
            <th class="px-3 py-3 font-semibold">طبقه</th>
            <th class="px-3 py-3 font-semibold">مالک / موبایل</th>
            <th class="px-3 py-3 font-semibold">ساکن / موبایل</th>
            <th class="px-3 py-3 font-semibold">وضعیت</th>
            <th class="px-3 py-3 font-semibold">کارت‌ها</th>
            <th class="px-3 py-3 text-left font-semibold">بدهی / بستانکاری</th>
            <th class="px-3 py-3 font-semibold">جزئیات</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="unit in units" :key="unit.id" class="hover:bg-slate-50">
            <td class="px-4 py-3 font-bold text-slate-900">
              <div>واحد {{ unit.unitNumber }}</div>
              <div class="text-[11px] font-normal text-slate-500">
                {{ unit.parkingCount }} پارکینگ
                <span v-if="unit.areaSqm"> • {{ unit.areaSqm }} م²</span>
              </div>
            </td>
            <td class="px-3 py-3 tabular-nums text-slate-700">{{ unit.floor }}</td>
            <td class="px-3 py-3 text-xs">
              <template v-if="getOwnerDisplay(unit).name || getOwnerDisplay(unit).phone">
                <div class="font-medium text-slate-900">{{ getOwnerDisplay(unit).name || '—' }}</div>
                <div class="tabular-nums text-[11px] text-slate-500" dir="ltr">{{ getOwnerDisplay(unit).phone || '—' }}</div>
              </template>
              <span v-else class="text-slate-400">—</span>
            </td>
            <td class="px-3 py-3 text-xs">
              <template v-if="getResidentDisplay(unit).name || getResidentDisplay(unit).phone">
                <div class="font-medium text-slate-900">{{ getResidentDisplay(unit).name || '—' }}</div>
                <div class="tabular-nums text-[11px] text-slate-500" dir="ltr">{{ getResidentDisplay(unit).phone || '—' }}</div>
              </template>
              <span v-else class="text-slate-400">—</span>
            </td>
            <td class="px-3 py-3">
              <UBadge size="xs" :color="unit.status === 'ACTIVE' ? 'success' : (unit.status === 'VACANT' ? 'warning' : 'neutral')" variant="subtle">
                {{ UNIT_STATUS_LABELS[unit.status] || unit.status }}
              </UBadge>
            </td>
            <td class="px-3 py-3 text-xs">
              <UButton :to="`/persons?unitId=${unit.id}`" size="xs" color="neutral" variant="ghost" icon="i-lucide-credit-card">
                {{ unit.bankCards?.length || 0 }}
              </UButton>
            </td>
            <td class="px-3 py-3 text-left text-xs">
              <div v-if="BigInt(unit.balance?.total?.debtAmount || 0) > 0n" class="text-rose-600">
                بدهکار: <SharedMoneyDisplay :value="unit.balance.total.debtAmount" />
              </div>
              <div v-else-if="BigInt(unit.balance?.total?.creditAmount || 0) > 0n" class="text-teal-700">
                بستانکار: <SharedMoneyDisplay :value="unit.balance.total.creditAmount" />
              </div>
              <span v-else class="text-slate-500">تسویه</span>
            </td>
            <td class="px-3 py-3">
              <UButton :to="`/units/${unit.id}`" size="xs" color="neutral" variant="outline">
                مشاهده
              </UButton>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <UModal v-model:open="modalOpen" title="افزودن واحد جدید">
      <template #body>
        <div class="space-y-4">
          <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
          <div class="grid grid-cols-2 gap-3">
            <UFormField label="شماره واحد" required>
              <UInput v-model="form.unitNumber" placeholder="مثلاً 101" class="w-full" />
            </UFormField>
            <UFormField label="طبقه" required>
              <UInput v-model.number="form.floor" type="number" class="w-full" />
            </UFormField>
            <UFormField label="متراژ (متر مربع)">
              <UInput v-model="form.areaSqm" type="number" step="0.01" class="w-full" />
            </UFormField>
            <UFormField label="وضعیت">
              <USelect v-model="form.status" :items="statusItems" class="w-full" />
            </UFormField>
            <UFormField label="نام مالک">
              <UInput v-model="form.ownerName" class="w-full" />
            </UFormField>
            <UFormField label="موبایل مالک">
              <UInput v-model="form.ownerPhone" dir="ltr" placeholder="0912..." class="w-full" />
            </UFormField>
            <UFormField label="نام ساکن">
              <UInput v-model="form.residentName" class="w-full" />
            </UFormField>
            <UFormField label="موبایل ساکن">
              <UInput v-model="form.residentPhone" dir="ltr" placeholder="0912..." class="w-full" />
            </UFormField>
            <UFormField label="تعداد پارکینگ">
              <UInput v-model.number="form.parkingCount" type="number" min="0" class="w-full" />
            </UFormField>
            <UFormField label="تعداد انباری">
              <UInput v-model.number="form.storageCount" type="number" min="0" class="w-full" />
            </UFormField>
          </div>
          <UFormField label="توضیحات">
            <UTextarea v-model="form.description" :rows="2" class="w-full" />
          </UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="modalOpen = false">انصراف</UButton>
          <UButton color="primary" :loading="submitting" @click="createUnit">ثبت واحد</UButton>
        </div>
      </template>
    </UModal>

    <UnitsExcelImportModal v-model="importModalOpen" @imported="refresh" />
  </div>
</template>
