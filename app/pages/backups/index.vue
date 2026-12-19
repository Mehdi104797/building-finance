<script setup>
import { formatJalaliDateTime } from '#shared/utils/jalali.js'

const api = useApi()
const { data, pending, refresh } = await useFetch('/api/backups')
const backups = computed(() => data.value?.data || [])
const targetDir = ref('')
const creating = ref(false)
const errorMsg = ref('')
const successMsg = ref('')

async function createBackup() {
  creating.value = true
  errorMsg.value = ''
  successMsg.value = ''
  try {
    const res = await api.post('/api/backups', { targetDir: targetDir.value || null })
    successMsg.value = `پشتیبان با موفقیت ساخته شد: ${res.data.fileName}`
    await refresh()
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    creating.value = false
  }
}
</script>

<template>
  <div class="space-y-5">
    <SharedPageHeader title="پشتیبان‌گیری و بازیابی" description="تهیه بسته کامل قابل انتقال شامل دیتابیس PostgreSQL، فایل‌های رسید و manifest با SHA-256" />

    <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
    <UAlert v-if="successMsg" color="success" :title="successMsg" />

    <div class="rounded-2xl border border-slate-200 bg-white p-5">
      <div class="flex flex-wrap items-end gap-3">
        <UFormField label="مسیر ذخیره دلخواه (خالی = ./storage/backups)" class="flex-1 min-w-64">
          <UInput v-model="targetDir" dir="ltr" placeholder="مثلاً D:\Backups\building-finance" class="w-full" />
        </UFormField>
        <UButton color="primary" icon="i-lucide-database-backup" :loading="creating" @click="createBackup">
          تهیه پشتیبان دستی
        </UButton>
      </div>
    </div>

    <SharedEmptyState v-if="!pending && backups.length === 0" icon="i-lucide-database-backup" title="هنوز نسخه پشتیبانی ثبت نشده است" />

    <div v-else class="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <table class="w-full text-right text-sm">
        <thead>
          <tr class="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
            <th class="px-4 py-3">نام فایل</th>
            <th class="px-4 py-3">نوع</th>
            <th class="px-4 py-3">وضعیت</th>
            <th class="px-4 py-3">تاریخ</th>
            <th class="px-4 py-3">حجم</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="b in backups" :key="b.id">
            <td class="px-4 py-2.5 text-xs tabular-nums">{{ b.fileName }}</td>
            <td class="px-4 py-2.5 text-xs">{{ b.type }}</td>
            <td class="px-4 py-2.5">
              <UBadge size="xs" :color="b.status === 'SUCCESS' ? 'success' : (b.status === 'FAILED' ? 'error' : 'neutral')" variant="subtle">
                {{ b.status }}
              </UBadge>
            </td>
            <td class="px-4 py-2.5 text-xs tabular-nums">{{ formatJalaliDateTime(b.startedAt) }}</td>
            <td class="px-4 py-2.5 text-xs tabular-nums">{{ b.sizeBytes ? `${Math.round(Number(b.sizeBytes) / 1024)} KB` : '—' }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
