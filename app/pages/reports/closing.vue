<script setup>
import { FISCAL_PERIOD_STATUS_LABELS } from '#shared/constants/index.js'

const api = useApi()
const { data: periodsRes, refresh: refreshPeriods } = await useFetch('/api/periods')
const periods = computed(() => periodsRes.value?.data || [])
const selectedId = ref('')
const checklist = ref(null)
const closingNotes = ref('')
const acknowledgeWarnings = ref(false)
const saving = ref(false)
const errorMsg = ref('')

watch(selectedId, async (id) => {
  checklist.value = null
  errorMsg.value = ''
  if (!id) return
  try {
    const res = await api.get(`/api/periods/${id}/closing-checklist`)
    checklist.value = res.data
  } catch (err) {
    errorMsg.value = err.message
  }
})

async function submitClose() {
  if (!selectedId.value) return
  saving.value = true
  errorMsg.value = ''
  try {
    await api.post(`/api/periods/${selectedId.value}/close`, {
      closingNotes: closingNotes.value,
      acknowledgeWarnings: acknowledgeWarnings.value
    })
    await refreshPeriods()
    const res = await api.get(`/api/periods/${selectedId.value}/closing-checklist`)
    checklist.value = res.data
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="space-y-5">
    <SharedPageHeader title="بستن حساب ماهانه" description="بررسی چک‌لیست پیش‌نیازها، ثبت گزارش نهایی و قفل کردن دوره مالی">
      <template #actions>
        <UButton to="/reports" color="neutral" variant="outline" icon="i-lucide-arrow-right">بازگشت به گزارش‌ها</UButton>
      </template>
    </SharedPageHeader>

    <UAlert v-if="errorMsg" color="error" :title="errorMsg" />

    <div class="rounded-2xl border border-slate-200 bg-white p-5">
      <UFormField label="انتخاب دوره مالی">
        <USelect
          v-model="selectedId"
          :items="periods.map((p) => ({ label: `${p.title} (${FISCAL_PERIOD_STATUS_LABELS[p.status]})`, value: p.id }))"
          placeholder="یک دوره مالی انتخاب کنید"
          class="max-w-sm"
        />
      </UFormField>
    </div>

    <div v-if="checklist" class="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
      <div class="flex items-center justify-between">
        <h3 class="font-bold text-slate-900">چک‌لیست کنترل دوره «{{ checklist.period.title }}»</h3>
        <UBadge :color="checklist.period.status === 'CLOSED' ? 'neutral' : 'success'" variant="subtle">
          {{ FISCAL_PERIOD_STATUS_LABELS[checklist.period.status] }}
        </UBadge>
      </div>

      <div class="space-y-2">
        <div
          v-for="check in checklist.checks"
          :key="check.key"
          class="flex items-center justify-between rounded-xl border px-4 py-3 text-sm"
          :class="check.passed ? 'border-teal-200 bg-teal-50/50' : (check.severity === 'blocking' ? 'border-rose-200 bg-rose-50' : 'border-amber-200 bg-amber-50')"
        >
          <div>
            <div class="font-semibold">{{ check.label }}</div>
            <div class="text-xs text-slate-600">{{ check.message }}</div>
          </div>
          <UIcon
            :name="check.passed ? 'i-lucide-check-circle-2' : 'i-lucide-alert-triangle'"
            class="h-5 w-5"
            :class="check.passed ? 'text-teal-700' : (check.severity === 'blocking' ? 'text-rose-600' : 'text-amber-600')"
          />
        </div>
      </div>

      <div v-if="checklist.period.status === 'OPEN'" class="space-y-3 border-t border-slate-200 pt-4">
        <UFormField label="یادداشت اختتامیه">
          <UTextarea v-model="closingNotes" :rows="2" class="w-full" />
        </UFormField>
        <UCheckbox v-model="acknowledgeWarnings" label="موارد هشداری را بررسی کرده و بستن دوره را تأیید می‌کنم." />
        <UButton color="primary" icon="i-lucide-lock" :disabled="!checklist.canClose" :loading="saving" @click="submitClose">
          نهایی‌سازی و بستن دوره
        </UButton>
      </div>
    </div>
  </div>
</template>
