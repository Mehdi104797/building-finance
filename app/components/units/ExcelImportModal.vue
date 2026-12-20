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
const defaultFloor = ref(1)
const unitsPerFloor = ref(0)
const ignoreDummyAreaOne = ref(true)
const commitResult = ref(null)

function resetState() {
  step.value = 'upload'
  selectedFile.value = null
  loadingPreview.value = false
  saving.value = false
  errorMsg.value = ''
  preview.value = null
  rows.value = []
  defaultFloor.value = 1
  unitsPerFloor.value = 0
  ignoreDummyAreaOne.value = true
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
    const res = await api.post('/api/units/import/preview', fd)
    preview.value = res.data
    rows.value = (res.data.rows || []).map((r) => ({ ...r }))
    ignoreDummyAreaOne.value = Boolean(res.data.allAreasAreOne)
    step.value = 'preview'
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    loadingPreview.value = false
  }
}

const selectedCount = computed(() => rows.value.filter((r) => r.selected).length)

const allSelectableChecked = computed({
  get: () => {
    const selectable = rows.value.filter((r) => !r.existsInDb && !r.duplicateInFile)
    return selectable.length > 0 && selectable.every((r) => r.selected)
  },
  set: (val) => {
    for (const r of rows.value) {
      if (!r.existsInDb && !r.duplicateInFile) r.selected = val
    }
  }
})

function applyFloorRule() {
  if (unitsPerFloor.value > 0) {
    rows.value.forEach((r, idx) => {
      r.floor = Math.floor(idx / unitsPerFloor.value) + 1
    })
  } else {
    rows.value.forEach((r) => {
      r.floor = Number(defaultFloor.value) || 1
    })
  }
}

watch(unitsPerFloor, (val) => {
  if (Number(val) > 0 && step.value === 'preview' && !preview.value?.hasExplicitFloors) {
    applyFloorRule()
  }
})

async function confirmAndSave() {
  const chosen = rows.value.filter((r) => r.selected)
  if (chosen.length === 0) {
    errorMsg.value = 'حداقل یک واحد را برای ذخیره انتخاب کنید.'
    return
  }
  saving.value = true
  errorMsg.value = ''
  try {
    const res = await api.post('/api/units/import/commit', {
      fileName: preview.value.fileName,
      fileSha256: preview.value.fileSha256,
      defaultFloor: Number(defaultFloor.value) || 1,
      ignoreDummyAreaOne: ignoreDummyAreaOne.value,
      skipExisting: true,
      rows: chosen.map((r) => ({
        rowNumber: r.rowNumber,
        title: r.title,
        unitNumber: r.unitNumber,
        floor: Number(r.floor) || 1,
        status: r.status,
        areaSqm: r.areaSqm,
        parkingCount: Number(r.parkingCount) || 0,
        storageCount: Number(r.storageCount) || 0,
        ownerName: r.ownerName || '',
        ownerPhone: r.ownerPhone || '',
        residentName: r.residentName || '',
        residentPhone: r.residentPhone || '',
        samePersonOwnerAndResident: Boolean(r.samePersonOwnerAndResident),
        description: r.description || ''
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
    :title="step === 'upload' ? 'ورود واحدها از فایل Excel' : (step === 'preview' ? 'پیش‌نمایش و تأیید واحدها' : 'نتیجه ذخیره در دیتابیس')"
    :ui="{ content: step === 'preview' ? 'sm:max-w-5xl' : 'sm:max-w-xl' }"
  >
    <template #body>
      <!-- مرحله ۱: انتخاب و آپلود فایل -->
      <div v-if="step === 'upload'" class="space-y-4">
        <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
        <div class="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center">
          <UIcon name="i-lucide-file-spreadsheet" class="mx-auto h-10 w-10 text-teal-700" />
          <p class="mt-2 text-sm font-semibold text-slate-800">فایل گزارش واحدها (.xlsx) را انتخاب کنید</p>
          <p class="mt-1 text-xs text-slate-500">
            ستون‌های پشتیبانی‌شده: عنوان، نام مالک، موبایل مالک، نام ساکن، موبایل ساکن، وضعیت واحد، بلوک، متراژ، تعداد افراد، تعداد پارکینگ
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
          ابتدا تمام واحدها، مالکان، ساکنان و هشدارها به صورت پیش‌نمایش نشان داده می‌شوند؛ فقط پس از تأیید شما در دیتابیس PostgreSQL ذخیره خواهند شد.
        </p>
      </div>

      <!-- مرحله ۲: پیش‌نمایش هوشمند و تأیید -->
      <div v-else-if="step === 'preview' && preview" class="space-y-4">
        <UAlert v-if="errorMsg" color="error" :title="errorMsg" />

        <UAlert
          v-if="!preview.dbConnected"
          color="warning"
          icon="i-lucide-database-zap"
          title="دیتابیس PostgreSQL در دسترس نیست"
          description="پیش‌نمایش فایل با موفقیت ساخته شد، اما برای ذخیره نهایی ابتدا PostgreSQL 16 و .env را متصل کنید."
        />

        <UAlert
          v-if="preview.alreadyImported"
          color="warning"
          icon="i-lucide-alert-triangle"
          title="این فایل قبلاً با همین محتوا (SHA-256) وارد شده است"
          description="واحدهای تکراری به صورت پیش‌فرض رد می‌شوند تا اطلاعات دوبار ثبت نشوند."
        />

        <div
          v-for="(w, idx) in preview.globalWarnings"
          :key="idx"
          class="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
        >
          {{ w }}
        </div>

        <!-- کارت‌های خلاصه پیش‌نمایش -->
        <div class="grid grid-cols-2 gap-3 sm:grid-cols-5">
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
            <div class="text-[11px] text-slate-500">کل واحدها</div>
            <div class="mt-1 text-lg font-bold tabular-nums">{{ preview.summary.totalRows }}</div>
          </div>
          <div class="rounded-xl border border-teal-200 bg-teal-50 p-3 text-center">
            <div class="text-[11px] text-teal-700">جدید (آماده ثبت)</div>
            <div class="mt-1 text-lg font-bold tabular-nums text-teal-800">{{ preview.summary.newUnitsCount }}</div>
          </div>
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
            <div class="text-[11px] text-slate-500">تکراری در DB</div>
            <div class="mt-1 text-lg font-bold tabular-nums text-slate-600">{{ preview.summary.existingUnitsCount }}</div>
          </div>
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
            <div class="text-[11px] text-slate-500">واحد خالی</div>
            <div class="mt-1 text-lg font-bold tabular-nums text-amber-600">{{ preview.summary.vacantCount }}</div>
          </div>
          <div class="rounded-xl border border-slate-200 bg-slate-50 p-3 text-center">
            <div class="text-[11px] text-slate-500">اشخاص یکتا</div>
            <div class="mt-1 text-lg font-bold tabular-nums">{{ preview.summary.uniquePersonsCount }}</div>
          </div>
        </div>

        <!-- تنظیمات کمکی قبل از ثبت -->
        <div class="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs">
          <UFormField label="طبقه پیش‌فرض">
            <UInput v-model.number="defaultFloor" type="number" class="w-20" size="xs" />
          </UFormField>
          <UFormField label="یا واحد در هر طبقه (محاسبه خودکار)">
            <UInput v-model.number="unitsPerFloor" type="number" min="0" placeholder="مثلاً 4" class="w-28" size="xs" />
          </UFormField>
          <UButton size="xs" color="neutral" variant="outline" @click="applyFloorRule">
            اعمال طبقه به همه
          </UButton>
          <UCheckbox
            v-if="preview.allAreasAreOne"
            v-model="ignoreDummyAreaOne"
            label="متراژ پیش‌فرض ۱ را خالی بگذار"
            class="mr-auto"
          />
        </div>

        <!-- جدول کامل پیش‌نمایش -->
        <div class="max-h-80 overflow-auto rounded-xl border border-slate-200">
          <table class="w-full text-right text-xs">
            <thead class="sticky top-0 bg-slate-100 text-slate-600">
              <tr>
                <th class="px-2 py-2.5">
                  <UCheckbox v-model="allSelectableChecked" />
                </th>
                <th class="px-2 py-2.5">واحد</th>
                <th class="px-2 py-2.5">طبقه</th>
                <th class="px-2 py-2.5">وضعیت</th>
                <th class="px-2 py-2.5">مالک / موبایل</th>
                <th class="px-2 py-2.5">ساکن / موبایل</th>
                <th class="px-2 py-2.5">پارکینگ / افراد</th>
                <th class="px-2 py-2.5">بررسی</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 bg-white">
              <tr
                v-for="r in rows"
                :key="r.rowNumber"
                :class="r.existsInDb || r.duplicateInFile ? 'bg-slate-50 opacity-60' : (r.warnings.length ? 'bg-amber-50/40' : '')"
              >
                <td class="px-2 py-2">
                  <UCheckbox v-model="r.selected" :disabled="r.existsInDb || r.duplicateInFile" />
                </td>
                <td class="px-2 py-2 font-bold text-slate-900">واحد {{ r.unitNumber }}</td>
                <td class="px-2 py-2">
                  <input
                    v-model.number="r.floor"
                    type="number"
                    min="-5"
                    max="200"
                    dir="ltr"
                    style="color-scheme: light;"
                    class="h-7 w-16 rounded-md border border-slate-300 bg-white px-2 text-center text-xs font-medium tabular-nums text-slate-900 focus:border-teal-600 focus:outline-none [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                  >
                </td>
                <td class="px-2 py-2">
                  <UBadge size="xs" :color="r.status === 'VACANT' ? 'warning' : 'success'" variant="subtle">
                    {{ r.statusLabel }}
                  </UBadge>
                </td>
                <td class="px-2 py-2">
                  <div class="font-medium text-slate-800">{{ r.ownerName || '—' }}</div>
                  <div class="tabular-nums text-[11px] text-slate-500">{{ r.ownerPhone || '—' }}</div>
                </td>
                <td class="px-2 py-2">
                  <span v-if="r.samePersonOwnerAndResident" class="text-[11px] text-teal-700">همان‌شخص مالک</span>
                  <template v-else>
                    <div class="font-medium text-slate-800">{{ r.residentName || '—' }}</div>
                    <div class="tabular-nums text-[11px] text-slate-500">{{ r.residentPhone || '—' }}</div>
                  </template>
                </td>
                <td class="px-2 py-2 tabular-nums text-slate-600">
                  {{ r.parkingCount }} پارکینگ
                  <span v-if="r.occupantsCount !== null"> / {{ r.occupantsCount }} نفر</span>
                </td>
                <td class="px-2 py-2">
                  <UBadge v-if="r.existsInDb" size="xs" color="neutral" variant="subtle">موجود در DB</UBadge>
                  <UBadge v-else-if="r.duplicateInFile" size="xs" color="error" variant="subtle">تکراری</UBadge>
                  <div v-else-if="r.warnings.length" class="max-w-44 text-[10px] text-amber-700">
                    {{ r.warnings.join(' | ') }}
                  </div>
                  <UBadge v-else size="xs" color="primary" variant="subtle">جدید</UBadge>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <!-- مرحله ۳: گزارش نهایی -->
      <div v-else-if="step === 'done' && commitResult" class="space-y-4 text-center">
        <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-teal-100 text-teal-700">
          <UIcon name="i-lucide-check-circle-2" class="h-7 w-7" />
        </div>
        <h3 class="text-base font-bold text-slate-900">ورود اطلاعات با موفقیت انجام شد</h3>
        <div class="grid grid-cols-2 gap-3 text-xs sm:grid-cols-4">
          <div class="rounded-xl bg-teal-50 p-3">
            <div class="text-teal-700">واحد ایجادشده</div>
            <div class="mt-1 text-lg font-bold text-teal-900">{{ commitResult.createdUnits }}</div>
          </div>
          <div class="rounded-xl bg-slate-50 p-3">
            <div class="text-slate-600">شخص جدید</div>
            <div class="mt-1 text-lg font-bold text-slate-900">{{ commitResult.createdPersons }}</div>
          </div>
          <div class="rounded-xl bg-slate-50 p-3">
            <div class="text-slate-600">ارتباط مالک/ساکن</div>
            <div class="mt-1 text-lg font-bold text-slate-900">{{ commitResult.createdParties }}</div>
          </div>
          <div class="rounded-xl bg-amber-50 p-3">
            <div class="text-amber-700">تکراری ردشده</div>
            <div class="mt-1 text-lg font-bold text-amber-800">{{ commitResult.skippedUnits }}</div>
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
            تأیید و ذخیره {{ selectedCount }} واحد
          </UButton>
        </div>
      </div>
    </template>
  </UModal>
</template>
