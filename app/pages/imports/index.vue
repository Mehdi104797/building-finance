<script setup>
import { IMPORT_TYPE_LABELS } from '#shared/constants/index.js'

const api = useApi()
const importType = ref('UNITS')
const selectedFile = ref(null)
const preview = ref(null)
const loading = ref(false)
const errorMsg = ref('')

const typeItems = Object.entries(IMPORT_TYPE_LABELS).map(([value, label]) => ({ value, label }))

function onFileChange(e) {
  selectedFile.value = e?.target?.files?.[0] || null
  preview.value = null
}

async function runPreview() {
  if (!selectedFile.value) {
    errorMsg.value = 'ابتدا یک فایل .xlsx انتخاب کنید.'
    return
  }
  loading.value = true
  errorMsg.value = ''
  try {
    const fd = new FormData()
    fd.append('file', selectedFile.value)
    fd.append('type', importType.value)
    const res = await api.post('/api/imports/preview', fd)
    preview.value = res.data
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="space-y-5">
    <SharedPageHeader title="ورود اطلاعات از Excel" description="بررسی ساختار، تشخیص فایل تکراری (SHA-256) و پیش‌نمایش داده‌ها قبل از ثبت نهایی" />

    <div class="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
      <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
      <div class="grid grid-cols-1 gap-4 md:grid-cols-3">
        <UFormField label="نوع داده">
          <USelect v-model="importType" :items="typeItems" class="w-full" />
        </UFormField>
        <UFormField label="انتخاب فایل Excel (.xlsx)">
          <input type="file" accept=".xlsx" class="block w-full text-xs text-slate-600" @change="onFileChange">
        </UFormField>
        <div class="flex items-end">
          <UButton color="primary" icon="i-lucide-eye" :loading="loading" @click="runPreview">
            بررسی و پیش‌نمایش
          </UButton>
        </div>
      </div>
    </div>

    <div v-if="preview" class="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
      <div class="flex items-center justify-between">
        <div class="text-sm font-bold">
          پیش‌نمایش فایل «{{ preview.fileName }}» ({{ preview.totalRows }} ردیف)
        </div>
        <UBadge v-if="preview.alreadyImported" color="warning" variant="subtle">
          این فایل قبلاً وارد شده است!
        </UBadge>
      </div>
      <div class="overflow-x-auto">
        <table class="w-full text-right text-xs">
          <thead>
            <tr class="border-b border-slate-200 bg-slate-50">
              <th class="px-3 py-2">#</th>
              <th v-for="h in preview.headers" :key="h" class="px-3 py-2">{{ h }}</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-for="r in preview.previewRows" :key="r.rowNumber">
              <td class="px-3 py-1.5 tabular-nums text-slate-500">{{ r.rowNumber }}</td>
              <td v-for="h in preview.headers" :key="h" class="px-3 py-1.5">{{ r.data[h] ?? '' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
