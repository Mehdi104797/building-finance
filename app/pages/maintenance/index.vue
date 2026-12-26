<script setup>
import { MAINTENANCE_STATUS_LABELS } from '#shared/constants/index.js'
import { formatJalali } from '#shared/utils/jalali.js'

const api = useApi()
const { data, pending, refresh } = await useFetch('/api/maintenance')
const tasks = computed(() => data.value?.data || [])
const statusItems = Object.entries(MAINTENANCE_STATUS_LABELS).map(([value, label]) => ({ value, label }))

const modalOpen = ref(false)
const saving = ref(false)
const errorMsg = ref('')
const form = reactive({
  title: '',
  description: '',
  reportedAt: '',
  assigneeName: '',
  status: 'NEW',
  estimatedCost: ''
})

async function submitTask() {
  saving.value = true
  errorMsg.value = ''
  try {
    await api.post('/api/maintenance', {
      ...form,
      estimatedCost: form.estimatedCost || null
    })
    modalOpen.value = false
    form.title = ''
    form.description = ''
    form.assigneeName = ''
    form.estimatedCost = ''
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
    <SharedPageHeader title="تعمیرات و امور ساختمان" description="ثبت و پیگیری تعمیرات، برآورد هزینه و اتصال به هزینه‌های واقعی">
      <template #actions>
        <UButton color="primary" icon="i-lucide-plus" @click="errorMsg = ''; modalOpen = true">
          ثبت کار جدید
        </UButton>
      </template>
    </SharedPageHeader>

    <SharedEmptyState v-if="!pending && tasks.length === 0" icon="i-lucide-wrench" title="موردی ثبت نشده است" />

    <div v-else class="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div v-for="t in tasks" :key="t.id" class="rounded-2xl border border-slate-200 bg-white p-5">
        <div class="flex items-start justify-between">
          <div>
            <h3 class="font-bold text-slate-900">{{ t.title }}</h3>
            <p class="mt-0.5 text-xs text-slate-700">تاریخ: {{ formatJalali(t.reportedAt) }} — مسئول: {{ t.assigneeName || '—' }}</p>
          </div>
          <UBadge size="xs" variant="subtle">{{ MAINTENANCE_STATUS_LABELS[t.status] }}</UBadge>
        </div>
        <p v-if="t.description" class="mt-3 text-sm text-slate-600">{{ t.description }}</p>
        <div class="mt-3 flex gap-4 text-xs text-slate-700">
          <span>برآورد: <SharedMoneyDisplay :value="t.estimatedCost" /></span>
          <span>هزینه نهایی: <SharedMoneyDisplay :value="t.finalCost" /></span>
        </div>
      </div>
    </div>

    <UModal v-model:open="modalOpen" title="ثبت مورد تعمیر جدید">
      <template #body>
        <div class="space-y-3">
          <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
          <UFormField label="عنوان" required><UInput v-model="form.title" class="w-full" /></UFormField>
          <UFormField label="شرح مشکل"><UTextarea v-model="form.description" :rows="3" class="w-full" /></UFormField>
          <div class="grid grid-cols-2 gap-3">
            <UFormField label="مسئول پیگیری"><UInput v-model="form.assigneeName" class="w-full" /></UFormField>
            <UFormField label="وضعیت"><USelect v-model="form.status" :items="statusItems" class="w-full" /></UFormField>
          </div>
          <UFormField label="تاریخ ثبت" required><SharedJalaliDateInput v-model="form.reportedAt" /></UFormField>
          <UFormField label="هزینه برآوردی"><SharedMoneyInput v-model="form.estimatedCost" /></UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="modalOpen = false">انصراف</UButton>
          <UButton color="primary" :loading="saving" @click="submitTask">ثبت</UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>
