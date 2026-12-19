<script setup>
import { UNIT_PARTY_ROLE_LABELS, RESPONSIBLE_PARTY_LABELS, CHARGE_TYPE_LABELS, TRANSACTION_STATUS_LABELS } from '#shared/constants/index.js'
import { formatJalali } from '#shared/utils/jalali.js'

const route = useRoute()
const api = useApi()
const id = computed(() => route.params.id)

const { data, refresh } = await useFetch(() => `/api/units/${id.value}`)
const { data: personsRes } = await useFetch('/api/persons', { query: { pageSize: 200 } })

const detail = computed(() => data.value?.data || null)
const personItems = computed(() =>
  (personsRes.value?.data || []).map((p) => ({ label: p.fullName, value: p.id }))
)
const roleItems = Object.entries(UNIT_PARTY_ROLE_LABELS).map(([value, label]) => ({ value, label }))

const partyModal = ref(false)
const partyError = ref('')
const savingParty = ref(false)
const partyForm = reactive({
  personId: '',
  role: 'OWNER',
  startDate: '',
  isPrimary: true,
  description: ''
})

async function addParty() {
  savingParty.value = true
  partyError.value = ''
  try {
    await api.post(`/api/units/${id.value}/parties`, partyForm)
    partyModal.value = false
    await refresh()
  } catch (err) {
    partyError.value = err.message
  } finally {
    savingParty.value = false
  }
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
        <UButton color="primary" icon="i-lucide-user-plus" @click="partyModal = true">افزودن مالک/ساکن</UButton>
      </template>
    </SharedPageHeader>

    <!-- خلاصه مالی تفکیک‌شده مالک و ساکن -->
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

    <!-- تاریخچه مالکیت و سکونت -->
    <div class="rounded-2xl border border-slate-200 bg-white p-5">
      <h3 class="mb-3 text-sm font-bold text-slate-900">تاریخچه مالکیت و سکونت</h3>
      <SharedEmptyState v-if="!detail.unit.parties?.length" title="شخصی به این واحد متصل نیست" />
      <table v-else class="w-full text-right text-sm">
        <thead>
          <tr class="border-b border-slate-200 text-xs text-slate-500">
            <th class="pb-2">نام</th>
            <th class="pb-2">نقش</th>
            <th class="pb-2">شروع</th>
            <th class="pb-2">پایان</th>
            <th class="pb-2">تماس</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="p in detail.unit.parties" :key="p.id">
            <td class="py-2 font-medium">{{ p.person.fullName }}</td>
            <td class="py-2">{{ UNIT_PARTY_ROLE_LABELS[p.role] || p.role }}</td>
            <td class="py-2 text-xs tabular-nums">{{ formatJalali(p.startDate) }}</td>
            <td class="py-2 text-xs tabular-nums">{{ p.endDate ? formatJalali(p.endDate) : 'فعال' }}</td>
            <td class="py-2 text-xs tabular-nums">{{ p.person.phone || '—' }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- شارژها و مطالبات واحد -->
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
            <th class="pb-2">تخصیص‌یافته</th>
            <th class="pb-2">مانده</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="c in detail.charges" :key="c.id">
            <td class="py-2">{{ c.fiscalPeriod.title }}</td>
            <td class="py-2 text-xs">{{ CHARGE_TYPE_LABELS[c.chargeType] }}</td>
            <td class="py-2 text-xs">{{ RESPONSIBLE_PARTY_LABELS[c.responsiblePartyType] }}</td>
            <td class="py-2"><SharedMoneyDisplay :value="c.amount" /></td>
            <td class="py-2 text-teal-700"><SharedMoneyDisplay :value="c.allocatedAmount" /></td>
            <td class="py-2 font-semibold text-rose-600"><SharedMoneyDisplay :value="c.remainingAmount" /></td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- تراکنش‌های واحد -->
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

    <UModal v-model:open="partyModal" title="افزودن ارتباط شخص با واحد">
      <template #body>
        <div class="space-y-4">
          <UAlert v-if="partyError" color="error" :title="partyError" />
          <UFormField label="شخص" required>
            <USelect v-model="partyForm.personId" :items="personItems" placeholder="انتخاب شخص" class="w-full" />
          </UFormField>
          <UFormField label="نقش" required>
            <USelect v-model="partyForm.role" :items="roleItems" class="w-full" />
          </UFormField>
          <UFormField label="تاریخ شروع مسئولیت" required>
            <SharedJalaliDateInput v-model="partyForm.startDate" />
          </UFormField>
          <UFormField label="توضیحات">
            <UTextarea v-model="partyForm.description" :rows="2" class="w-full" />
          </UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="partyModal = false">انصراف</UButton>
          <UButton color="primary" :loading="savingParty" @click="addParty">ثبت ارتباط</UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>
