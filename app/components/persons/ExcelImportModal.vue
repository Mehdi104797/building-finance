<script setup>
const props = defineProps({
  modelValue: { type: Boolean, default: false }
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
const rows = ref([])
const linkToExistingUnits = ref(true)
const commitResult = ref(null)

function resetState() {
  step.value = 'upload'
  selectedFile.value = null
  loadingPreview.value = false
  saving.value = false
  errorMsg.value = ''
  preview.value = null
  rows.value = []
  linkToExistingUnits.value = true
  commitResult.value = null
}

watch(isOpen, (open) => {
  if (open && step.value === 'done') resetState()
})

function onFileChange(event) {
  errorMsg.value = ''
  selectedFile.value = event?.target?.files?.[0] || null
}

async function uploadAndPreview() {
  if (!selectedFile.value) {
    errorMsg.value = 'لطفاً یک فایل Excel با پسوند .xlsx انتخاب کنید.'
    return
  }
  loadingPreview.value = true
  errorMsg.value = ''
  try {
    const fd = new FormData()
    fd.append('file', selectedFile.value)
    const res = await api.post('/api/persons/import/preview', fd)
    preview.value = res.data
    rows.value = (res.data.rows || []).map((r) => ({ ...r }))
    step.value = 'preview'
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    loadingPreview.value = false
  }
}

const selectedCount = computed(() => rows.value.filter((r) => r.selected).length)

const allChecked = computed({
  get: () => rows.value.length > 0 && rows.value.every((r) => r.selected),
  set: (val) => {
    for (const r of rows.value) r.selected = val
  }
})

async function confirmAndSave() {
  const chosen = rows.value.filter((r) => r.selected)
  if (chosen.length === 0) {
    errorMsg.value = 'حداقل یک شخص را برای ذخیره انتخاب کنید.'
    return
  }
  saving.value = true
  errorMsg.value = ''
  try {
    const res = await api.post('/api/persons/import/commit', {
      fileName: preview.value.fileName,
      fileSha256: preview.value.fileSha256,
      linkToExistingUnits: linkToExistingUnits.value,
      rows: chosen.map((r) => ({
        fullName: r.fullName,
        phone: r.phone || '',
        links: (r.links || []).map((l) => ({
          unitNumber: l.unitNumber,
          role: l.role
        }))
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
    :title="step === 'upload' ? 'ورود اشخاص (مالکان و ساکنان) از Excel' : (step === 'preview' ? 'پیش‌نمایش و تأیید اشخاص' : 'نتیجه ذخیره در دیتابیس')"
    :ui="{ content: step === 'preview' ? 'sm:max-w-5xl' : 'sm:max-w-xl' }"
  >
    <template #body>
      <!-- مرحله ۱: انتخاب فایل -->
      <div v-if="step === 'upload'" class="space-y-4">
        <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
        <div class="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <UIcon name="i-lucide-users" class="mx-auto h-10 w-10 text-teal-700" />
          <p class="mt-2 text-sm font-semibold text-slate-800">فایل گزارش واحدها (.xlsx) را انتخاب کنید</p>
          <p class="mt-1 text-xs text-slate-700">
            مالک‌ها و ساکن‌ها همراه شماره تماس و واحد مرتبط به صورت هوشمند استخراج و یکتاسازی می‌شوند.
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
        <p class="text-xs text-slate-700">
          اگر مالک و ساکن یک واحد یک نفر باشند (مثل یک شماره موبایل و نام مشابه)، به عنوان یک شخص با هر دو نقش مالک و ساکن ادغام می‌شوند.
        </p>
      </div>

      <!-- مرحله ۲: پیش‌نمایش و تأیید -->
      <div v-else-if="step === 'preview' && preview" class="space-y-4">
        <UAlert v-if="errorMsg" color="error" :title="errorMsg" />

        <UAlert
          v-if="!preview.dbConnected"
          color="warning"
          icon="i-lucide-database-zap"
          title="دیتابیس PostgreSQL در دسترس نیست"
          description="پیش‌نمایش اشخاص استخراج شد، اما برای ذخیره نهایی ابتدا PostgreSQL 16 و .env را متصل کنید."
        />

        <UAlert
          v-if="preview.alreadyImported"
          color="warning"
          icon="i-lucide-alert-triangle"
          title="این فایل قبلاً برای اشخاص وارد شده است"
          description="اشخاص موجود دوباره ساخته نمی‌شوند و فقط اتصالات جدید به واحدها (در صورت نبودن) ثبت خواهند شد."
        />

        <div class="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
            <div class="text-[11px] text-slate-700">اشخاص یکتا</div>
            <div class="mt-1 text-lg font-bold tabular-nums">{{ preview.summary.totalPersons }}</div>
          </div>
          <div class="rounded-xl border border-teal-200 bg-teal-50 p-3 text-center">
            <div class="text-[11px] text-teal-700">شخص جدید</div>
            <div class="mt-1 text-lg font-bold tabular-nums text-teal-800">{{ preview.summary.newPersonsCount }}</div>
          </div>
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
            <div class="text-[11px] text-slate-700">موجود در DB</div>
            <div class="mt-1 text-lg font-bold tabular-nums">{{ preview.summary.existingPersonsCount }}</div>
          </div>
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
            <div class="text-[11px] text-slate-700">کل ارتباط واحدها</div>
            <div class="mt-1 text-lg font-bold tabular-nums">{{ preview.summary.totalLinks }}</div>
          </div>
          <div class="rounded-xl border border-amber-200 bg-amber-50 p-3 text-center">
            <div class="text-[11px] text-amber-700">هشدار موبایل مشترک</div>
            <div class="mt-1 text-lg font-bold tabular-nums text-amber-800">{{ preview.summary.warningRowsCount }}</div>
          </div>
        </div>

        <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-xs">
          <UCheckbox
            v-model="linkToExistingUnits"
            label="اشخاص را به واحدهای موجود در دیتابیس متصل کن (مالک / ساکن)"
          />
          <span v-if="preview.dbConnected && preview.summary.missingUnitsLinksCount > 0" class="text-amber-700">
            {{ preview.summary.missingUnitsLinksCount }} ارتباط به واحدهایی است که هنوز در دیتابیس ثبت نشده‌اند.
          </span>
        </div>

        <div class="max-h-80 overflow-auto rounded-xl border border-slate-200">
          <table class="w-full text-right text-xs">
            <thead class="sticky top-0 bg-slate-100 text-slate-600">
              <tr>
                <th class="px-2 py-2.5"><UCheckbox v-model="allChecked" /></th>
                <th class="px-3 py-2.5">نام و نام خانوادگی</th>
                <th class="px-3 py-2.5">شماره تماس</th>
                <th class="px-3 py-2.5">واحدها و نقش‌ها</th>
                <th class="px-3 py-2.5">وضعیت</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 bg-white">
              <tr
                v-for="r in rows"
                :key="r.key"
                :class="r.warnings.length ? 'bg-amber-50/40' : ''"
              >
                <td class="px-2 py-2"><UCheckbox v-model="r.selected" /></td>
                <td class="px-3 py-2 font-semibold text-slate-900">{{ r.fullName }}</td>
                <td class="px-3 py-2 tabular-nums text-slate-600">{{ r.phone || '—' }}</td>
                <td class="px-3 py-2">
                  <div class="flex flex-wrap gap-1">
                    <UBadge
                      v-for="(l, idx) in r.links"
                      :key="idx"
                      size="xs"
                      :color="l.role === 'OWNER' ? 'primary' : 'neutral'"
                      variant="subtle"
                    >
                      واحد {{ l.unitNumber }} ({{ l.roleLabel }})
                    </UBadge>
                  </div>
                </td>
                <td class="px-3 py-2">
                  <div class="space-y-1">
                    <UBadge v-if="r.existsInDb" size="xs" color="neutral" variant="subtle">موجود در DB</UBadge>
                    <UBadge v-else size="xs" color="success" variant="subtle">جدید</UBadge>
                    <div v-if="r.warnings.length" class="max-w-48 text-[10px] text-amber-700">
                      {{ r.warnings.join(' | ') }}
                    </div>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- مرحله ۳: گزارش نتیجه -->
      <div v-else-if="step === 'done' && commitResult" class="space-y-4 text-center">
        <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-teal-100 text-teal-700">
          <UIcon name="i-lucide-check-circle-2" class="h-7 w-7" />
        </div>
        <h3 class="text-base font-bold text-slate-900">ورود اشخاص با موفقیت انجام شد</h3>
        <div class="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
          <div class="rounded-xl bg-teal-50 p-3">
            <div class="text-teal-700">شخص جدید</div>
            <div class="mt-1 text-lg font-bold text-teal-900">{{ commitResult.createdPersons }}</div>
          </div>
          <div class="rounded-xl bg-slate-50 p-3">
            <div class="text-slate-600">قبلاً موجود</div>
            <div class="mt-1 text-lg font-bold text-slate-900">{{ commitResult.skippedPersons }}</div>
          </div>
          <div class="rounded-xl bg-teal-50 p-3">
            <div class="text-teal-700">اتصال به واحد</div>
            <div class="mt-1 text-lg font-bold text-teal-900">{{ commitResult.createdParties }}</div>
          </div>
          <div class="rounded-xl bg-amber-50 p-3">
            <div class="text-amber-700">واحد تعریف‌نشده</div>
            <div class="mt-1 text-lg font-bold text-amber-800">{{ commitResult.skippedMissingUnits }}</div>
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
            icon="i-lucide-eye"
            :loading="loadingPreview"
            @click="uploadAndPreview"
          >
            بررسی و پیش‌نمایش
          </UButton>
          <UButton
            v-else-if="step === 'preview'"
            color="primary"
            icon="i-lucide-check"
            :loading="saving"
            :disabled="!preview?.dbConnected || selectedCount === 0"
            @click="confirmAndSave"
          >
            تأیید و ذخیره {{ selectedCount }} شخص
          </UButton>
        </div>
      </div>
    </template>
  </UModal>
</template>
