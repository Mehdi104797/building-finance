<script setup>
import { formatJalali } from '#shared/utils/jalali.js'

const api = useApi()
const search = ref('')
const filter = ref('ALL')

const { data: debtsRes, pending, refresh } = await useFetch('/api/debts', {
  query: computed(() => ({
    search: search.value || undefined,
    filter: filter.value !== 'ALL' ? filter.value : undefined
  }))
})

const snapshot = computed(() => debtsRes.value?.data?.snapshot || null)
const rawRecords = computed(() => debtsRes.value?.data?.records || [])

const sortBy = ref('unit_asc')
const sortItems = [
  { label: 'شماره واحد (صعودی)', value: 'unit_asc' },
  { label: 'شماره واحد (نزولی)', value: 'unit_desc' },
  { label: 'بدهی کل (بیشترین به کمترین)', value: 'total_desc' },
  { label: 'بدهی کل (کمترین به بیشترین)', value: 'total_asc' },
  { label: 'بدهی ساکن (بیشترین به کمترین)', value: 'resident_desc' },
  { label: 'بدهی ساکن (کمترین به بیشترین)', value: 'resident_asc' },
  { label: 'بدهی مالک (بیشترین به کمترین)', value: 'owner_desc' },
  { label: 'بدهی مالک (کمترین به بیشترین)', value: 'owner_asc' }
]

function toggleSort(field) {
  const descKey = `${field}_desc`
  const ascKey = `${field}_asc`
  if (field === 'unit') {
    sortBy.value = sortBy.value === ascKey ? descKey : ascKey
  } else {
    sortBy.value = sortBy.value === descKey ? ascKey : descKey
  }
}

function sortIconFor(field) {
  if (sortBy.value === `${field}_asc`) return 'i-lucide-arrow-up'
  if (sortBy.value === `${field}_desc`) return 'i-lucide-arrow-down'
  return 'i-lucide-arrow-up-down'
}

const records = computed(() => {
  const list = [...rawRecords.value]
  const [field, dir] = sortBy.value.split('_')
  const mul = dir === 'desc' ? -1 : 1

  const compareBigInt = (a, b) => (a > b ? 1 : (a < b ? -1 : 0))
  const compareUnit = (a, b) => {
    const na = parseInt(a.unitNumber, 10)
    const nb = parseInt(b.unitNumber, 10)
    if (!Number.isNaN(na) && !Number.isNaN(nb)) return na - nb
    return String(a.unitNumber || '').localeCompare(String(b.unitNumber || ''), 'fa')
  }

  list.sort((a, b) => {
    if (field === 'unit') return compareUnit(a, b) * mul
    const fieldMap = {
      total: 'totalDebt',
      resident: 'residentDebt',
      owner: 'ownerDebt'
    }
    const key = fieldMap[field] || 'totalDebt'
    const va = BigInt(a[key] || 0)
    const vb = BigInt(b[key] || 0)
    const diff = compareBigInt(va, vb)
    return diff !== 0 ? diff * mul : compareUnit(a, b)
  })
  return list
})

const filterItems = [
  { label: 'همه واحدهای بدهکار', value: 'ALL' },
  { label: 'دارای بدهی ساکن', value: 'RESIDENT' },
  { label: 'دارای بدهی مالک', value: 'OWNER' },
  { label: 'دارای اختلاف جمع اقلام', value: 'MISMATCH' }
]

// پرونده جزئیات بدهی یک واحد
const detailOpen = ref(false)
const selectedRecord = ref(null)

function openDossier(record) {
  selectedRecord.value = record
  detailOpen.value = true
}

// مودال آپلود و پیش‌نمایش اکسل آپارتمانا
const uploadOpen = ref(false)
const selectedFile = ref(null)
const previewLoading = ref(false)
const committing = ref(false)
const errorMsg = ref('')
const successMsg = ref('')
const previewData = ref(null)

function openUploadModal() {
  errorMsg.value = ''
  selectedFile.value = null
  previewData.value = null
  uploadOpen.value = true
}

function onFileChange(e) {
  errorMsg.value = ''
  previewData.value = null
  selectedFile.value = e?.target?.files?.[0] || null
}

async function runPreview() {
  if (!selectedFile.value) {
    errorMsg.value = 'ابتدا فایل Excel بدهکاران آپارتمانا (.xlsx) را انتخاب کنید.'
    return
  }
  previewLoading.value = true
  errorMsg.value = ''
  try {
    const fd = new FormData()
    fd.append('file', selectedFile.value)
    const res = await api.post('/api/debts/import/preview', fd)
    previewData.value = res.data
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    previewLoading.value = false
  }
}

async function commitImport() {
  if (!selectedFile.value) return
  committing.value = true
  errorMsg.value = ''
  successMsg.value = ''
  try {
    const fd = new FormData()
    fd.append('file', selectedFile.value)
    const res = await api.post('/api/debts/import/commit', fd)
    uploadOpen.value = false
    selectedFile.value = null
    previewData.value = null
    successMsg.value = `پرونده بدهی ${res.data.unitCount} واحد با موفقیت از فایل جدید به‌روزرسانی شد.`
    await refresh()
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    committing.value = false
  }
}
</script>

<template>
  <div class="space-y-5">
    <SharedPageHeader
      title="پرونده بدهی واحدها"
      description="به‌روزرسانی فقط از طریق آپلود فایل اکسل بدهکاران آپارتمانا (بدون اثر روی موجودی حساب و تراکنش‌ها)"
    >
      <template #actions>
        <UButton color="primary" icon="i-lucide-upload" @click="openUploadModal">
          به‌روزرسانی از اکسل آپارتمانا
        </UButton>
      </template>
    </SharedPageHeader>

    <UAlert v-if="successMsg" color="success" :title="successMsg" />

    <!-- کارت‌های خلاصه بدهی ساختمان -->
    <div v-if="snapshot" class="space-y-3">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div class="rounded-2xl border border-rose-200 bg-rose-50 p-4">
          <div class="text-xs font-medium text-rose-800">کل بدهی ساختمان</div>
          <div class="mt-1.5 text-xl font-bold text-rose-900">
            <SharedMoneyDisplay :value="snapshot.totalDebt" />
          </div>
        </div>
        <div class="rounded-2xl border border-amber-200 bg-amber-50 p-4">
          <div class="text-xs font-medium text-amber-800">جمع بدهی ساکنین</div>
          <div class="mt-1.5 text-xl font-bold text-amber-900">
            <SharedMoneyDisplay :value="snapshot.totalResidentDebt" />
          </div>
        </div>
        <div class="rounded-2xl border border-slate-200 bg-white p-4">
          <div class="text-xs font-medium text-slate-700">جمع بدهی مالکین</div>
          <div class="mt-1.5 text-xl font-bold text-slate-900">
            <SharedMoneyDisplay :value="snapshot.totalOwnerDebt" />
          </div>
        </div>
        <div class="rounded-2xl border border-slate-200 bg-white p-4">
          <div class="text-xs font-medium text-slate-700">واحدهای بدهکار</div>
          <div class="mt-1.5 flex items-baseline gap-2">
            <span class="text-xl font-bold tabular-nums text-slate-900">{{ snapshot.unitCount }}</span>
            <span class="text-xs text-slate-700">({{ snapshot.itemCount }} ردیف بدهی)</span>
          </div>
        </div>
      </div>

      <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-700">
        <div>
          آخرین فایل بارگذاری‌شده:
          <strong class="text-slate-900">{{ snapshot.fileName }}</strong>
          • تاریخ به‌روزرسانی:
          <span class="tabular-nums font-semibold">{{ formatJalali(snapshot.importedAt) }}</span>
        </div>
        <UBadge v-if="snapshot.mismatchCount > 0" color="warning" variant="subtle" size="xs">
          {{ snapshot.mismatchCount }} واحد دارای اختلاف بین جمع کل آپارتمانا و جمع ریز اقلام
        </UBadge>
      </div>
    </div>

    <!-- فیلتر و جست‌وجو -->
    <div v-if="snapshot" class="flex flex-wrap items-center gap-3">
      <UInput v-model="search" icon="i-lucide-search" placeholder="جست‌وجوی شماره واحد یا نام مالک/ساکن..." class="w-72" />
      <USelect v-model="filter" :items="filterItems" class="w-52" />
      <USelect v-model="sortBy" :items="sortItems" class="w-60" />
      <UButton icon="i-lucide-refresh-cw" color="neutral" variant="outline" size="sm" :loading="pending" @click="refresh" />
    </div>

    <SharedEmptyState
      v-if="!pending && !snapshot"
      icon="i-lucide-file-warning"
      title="هنوز فایل بدهی‌ها بارگذاری نشده است"
      description="برای ساخت پرونده بدهی هر واحد، فایل اکسل بدهکاران آپارتمانا (.xlsx) را بارگذاری کنید."
    >
      <template #action>
        <UButton color="primary" icon="i-lucide-upload" @click="openUploadModal">
          بارگذاری اولین اکسل بدهی
        </UButton>
      </template>
    </SharedEmptyState>

    <SharedEmptyState
      v-else-if="!pending && records.length === 0"
      icon="i-lucide-search-x"
      title="واحدی با این فیلتر یافت نشد"
    />

    <!-- جدول پرونده واحدهای بدهکار -->
    <div v-else-if="snapshot" class="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <table class="w-full text-right text-sm">
        <thead>
          <tr class="border-b border-slate-200 bg-slate-50 text-xs text-slate-700">
            <th class="px-4 py-3">
              <button type="button" class="inline-flex items-center gap-1 font-semibold hover:text-teal-700" @click="toggleSort('unit')">
                <span>واحد</span>
                <UIcon :name="sortIconFor('unit')" class="h-3.5 w-3.5" :class="sortBy.startsWith('unit_') ? 'text-teal-700' : 'text-slate-600'" />
              </button>
            </th>
            <th class="px-4 py-3">ساکن</th>
            <th class="px-4 py-3">مالک</th>
            <th class="px-4 py-3">
              <button type="button" class="inline-flex items-center gap-1 font-semibold hover:text-teal-700" @click="toggleSort('resident')">
                <span>بدهی ساکن</span>
                <UIcon :name="sortIconFor('resident')" class="h-3.5 w-3.5" :class="sortBy.startsWith('resident_') ? 'text-teal-700' : 'text-slate-600'" />
              </button>
            </th>
            <th class="px-4 py-3">
              <button type="button" class="inline-flex items-center gap-1 font-semibold hover:text-teal-700" @click="toggleSort('owner')">
                <span>بدهی مالک</span>
                <UIcon :name="sortIconFor('owner')" class="h-3.5 w-3.5" :class="sortBy.startsWith('owner_') ? 'text-teal-700' : 'text-slate-600'" />
              </button>
            </th>
            <th class="px-4 py-3">
              <button type="button" class="inline-flex items-center gap-1 font-semibold hover:text-teal-700" @click="toggleSort('total')">
                <span>جمع کل بدهی</span>
                <UIcon :name="sortIconFor('total')" class="h-3.5 w-3.5" :class="sortBy.startsWith('total_') ? 'text-teal-700' : 'text-slate-600'" />
              </button>
            </th>
            <th class="px-4 py-3">وضعیت اقلام</th>
            <th class="px-4 py-3">پرونده</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr
            v-for="r in records"
            :key="r.id"
            class="cursor-pointer hover:bg-slate-50"
            @click="openDossier(r)"
          >
            <td class="px-4 py-2.5 font-bold text-slate-900">{{ r.unitLabel || `واحد ${r.unitNumber}` }}</td>
            <td class="px-4 py-2.5 text-xs text-slate-800">{{ r.residentName || '—' }}</td>
            <td class="px-4 py-2.5 text-xs text-slate-800">{{ r.ownerName || '—' }}</td>
            <td class="px-4 py-2.5 text-xs font-semibold text-amber-800">
              <SharedMoneyDisplay v-if="BigInt(r.residentDebt) > 0n" :value="r.residentDebt" />
              <span v-else class="text-slate-600">—</span>
            </td>
            <td class="px-4 py-2.5 text-xs font-semibold text-slate-800">
              <SharedMoneyDisplay v-if="BigInt(r.ownerDebt) > 0n" :value="r.ownerDebt" />
              <span v-else class="text-slate-600">—</span>
            </td>
            <td class="px-4 py-2.5 font-bold text-rose-700">
              <SharedMoneyDisplay :value="r.totalDebt" />
            </td>
            <td class="px-4 py-2.5 text-xs">
              <span class="tabular-nums text-slate-700">{{ r.items?.length || 0 }} مورد</span>
              <UBadge v-if="BigInt(r.discrepancy) !== 0n" color="warning" variant="subtle" size="xs" class="mr-1.5">
                اختلاف جمع
              </UBadge>
            </td>
            <td class="px-4 py-2.5" @click.stop>
              <UButton size="xs" color="primary" variant="soft" icon="i-lucide-folder-open" @click="openDossier(r)">
                مشاهده
              </UButton>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <!-- مودال پرونده کامل بدهی یک واحد -->
    <UModal
      v-model:open="detailOpen"
      :title="selectedRecord ? `پرونده بدهی ${selectedRecord.unitLabel}` : 'پرونده بدهی واحد'"
      :ui="{ content: 'sm:max-w-3xl' }"
    >
      <template #body>
        <div v-if="selectedRecord" class="space-y-4">
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
            <div class="rounded-xl border border-amber-200 bg-amber-50 p-3">
              <div class="text-amber-800">بدهی ساکن</div>
              <div class="mt-1 text-base font-bold text-amber-900">
                <SharedMoneyDisplay :value="selectedRecord.residentDebt" />
              </div>
              <div v-if="selectedRecord.residentName" class="mt-1 text-[11px] text-amber-800">{{ selectedRecord.residentName }}</div>
            </div>
            <div class="rounded-xl border border-slate-200 bg-slate-50 p-3">
              <div class="text-slate-700">بدهی مالک</div>
              <div class="mt-1 text-base font-bold text-slate-900">
                <SharedMoneyDisplay :value="selectedRecord.ownerDebt" />
              </div>
              <div v-if="selectedRecord.ownerName" class="mt-1 text-[11px] text-slate-700">{{ selectedRecord.ownerName }}</div>
            </div>
            <div class="rounded-xl border border-rose-200 bg-rose-50 p-3">
              <div class="text-rose-800">جمع کل اعلامی آپارتمانا</div>
              <div class="mt-1 text-base font-bold text-rose-900">
                <SharedMoneyDisplay :value="selectedRecord.totalDebt" />
              </div>
            </div>
          </div>

          <UAlert
            v-if="BigInt(selectedRecord.discrepancy) !== 0n"
            color="warning"
            variant="subtle"
            icon="i-lucide-alert-triangle"
            title="اختلاف بین جمع کل آپارتمانا و جمع ریز اقلام"
          >
            <template #description>
              جمع ریز اقلام جدول زیر:
              <SharedMoneyDisplay :value="selectedRecord.itemsSum" />
              • جمع کل اعلامی فایل:
              <SharedMoneyDisplay :value="selectedRecord.totalDebt" />
              • اختلاف:
              <SharedMoneyDisplay :value="selectedRecord.discrepancy" />
              (احتمالاً بستانکاری یا مانده قبلی در نرم‌افزار آپارتمانا)
            </template>
          </UAlert>

          <div class="max-h-96 overflow-auto rounded-xl border border-slate-200">
            <table class="w-full text-right text-xs">
              <thead class="sticky top-0 bg-slate-100 text-slate-700">
                <tr>
                  <th class="px-3 py-2.5">#</th>
                  <th class="px-3 py-2.5">عنوان بدهی / شارژ</th>
                  <th class="px-3 py-2.5">بدهی ساکن</th>
                  <th class="px-3 py-2.5">بدهی مالک</th>
                  <th class="px-3 py-2.5">جمع ردیف</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100 bg-white">
                <tr v-for="(it, idx) in selectedRecord.items" :key="it.id">
                  <td class="px-3 py-2 tabular-nums text-slate-700">{{ idx + 1 }}</td>
                  <td class="px-3 py-2 font-medium text-slate-900">{{ it.title }}</td>
                  <td class="px-3 py-2">
                    <SharedMoneyDisplay v-if="BigInt(it.residentDebt) > 0n" :value="it.residentDebt" />
                    <span v-else class="text-slate-600">—</span>
                  </td>
                  <td class="px-3 py-2">
                    <SharedMoneyDisplay v-if="BigInt(it.ownerDebt) > 0n" :value="it.ownerDebt" />
                    <span v-else class="text-slate-600">—</span>
                  </td>
                  <td class="px-3 py-2 font-bold text-slate-900">
                    <SharedMoneyDisplay :value="it.detailTotal" />
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end">
          <UButton color="neutral" variant="outline" @click="detailOpen = false">بستن</UButton>
        </div>
      </template>
    </UModal>

    <!-- مودال آپلود و پیش‌نمایش اکسل بدهکاران آپارتمانا -->
    <UModal
      v-model:open="uploadOpen"
      title="به‌روزرسانی پرونده بدهی‌ها از اکسل آپارتمانا"
      :ui="{ content: previewData ? 'sm:max-w-3xl' : 'sm:max-w-xl' }"
    >
      <template #body>
        <div class="space-y-4">
          <UAlert v-if="errorMsg" color="error" :title="errorMsg" />

          <div class="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 text-center">
            <UIcon name="i-lucide-file-spreadsheet" class="mx-auto h-9 w-9 text-teal-700" />
            <p class="mt-2 text-sm font-semibold text-slate-900">فایل Excel بدهکاران آپارتمانا (.xlsx) را انتخاب کنید</p>
            <p class="mt-1 text-xs text-slate-700">
              مبالغ فایل (تومان) به‌صورت خودکار به ریال تبدیل و ذخیره می‌شوند. با تأیید نهایی، پرونده قبلی با اطلاعات این فایل جایگزین می‌شود.
            </p>
            <input
              type="file"
              accept=".xlsx"
              class="mx-auto mt-4 block text-xs text-slate-700"
              @change="onFileChange"
            >
            <p v-if="selectedFile" class="mt-2 text-xs font-medium text-teal-700">
              فایل انتخاب‌شده: {{ selectedFile.name }}
            </p>
          </div>

          <div v-if="previewData" class="space-y-3">
            <div class="grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
              <div class="rounded-xl border border-slate-200 bg-white p-3 text-center">
                <div class="text-slate-700">واحدهای بدهکار</div>
                <div class="mt-1 text-lg font-bold tabular-nums">{{ previewData.summary.unitCount }}</div>
              </div>
              <div class="rounded-xl border border-slate-200 bg-white p-3 text-center">
                <div class="text-slate-700">تعداد اقلام بدهی</div>
                <div class="mt-1 text-lg font-bold tabular-nums">{{ previewData.summary.itemCount }}</div>
              </div>
              <div class="rounded-xl border border-rose-200 bg-rose-50 p-3 text-center">
                <div class="text-rose-800">کل بدهی</div>
                <div class="mt-1 text-sm font-bold text-rose-900">
                  <SharedMoneyDisplay :value="previewData.summary.totalDebt" />
                </div>
              </div>
              <div class="rounded-xl border border-amber-200 bg-amber-50 p-3 text-center">
                <div class="text-amber-800">اختلاف جمع اقلام</div>
                <div class="mt-1 text-lg font-bold tabular-nums text-amber-900">{{ previewData.summary.mismatchCount }}</div>
              </div>
            </div>

            <div class="max-h-64 overflow-auto rounded-xl border border-slate-200">
              <table class="w-full text-right text-xs">
                <thead class="sticky top-0 bg-slate-100 text-slate-700">
                  <tr>
                    <th class="px-3 py-2">واحد</th>
                    <th class="px-3 py-2">تعداد اقلام</th>
                    <th class="px-3 py-2">بدهی ساکن</th>
                    <th class="px-3 py-2">بدهی مالک</th>
                    <th class="px-3 py-2">جمع کل</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100 bg-white">
                  <tr v-for="u in previewData.units" :key="u.unitNumber">
                    <td class="px-3 py-1.5 font-semibold">
                      {{ u.unitLabel }}
                      <UBadge v-if="BigInt(u.discrepancy) !== 0n" color="warning" variant="subtle" size="xs" class="mr-1">اختلاف</UBadge>
                    </td>
                    <td class="px-3 py-1.5 tabular-nums">{{ u.itemCount }}</td>
                    <td class="px-3 py-1.5"><SharedMoneyDisplay :value="u.residentDebt" /></td>
                    <td class="px-3 py-1.5"><SharedMoneyDisplay :value="u.ownerDebt" /></td>
                    <td class="px-3 py-1.5 font-bold text-rose-700"><SharedMoneyDisplay :value="u.totalDebt" /></td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="uploadOpen = false">انصراف</UButton>
          <UButton
            v-if="!previewData"
            color="primary"
            icon="i-lucide-scan-search"
            :loading="previewLoading"
            @click="runPreview"
          >
            بررسی و پیش‌نمایش
          </UButton>
          <UButton
            v-else
            color="primary"
            icon="i-lucide-check"
            :loading="committing"
            @click="commitImport"
          >
            تأیید و به‌روزرسانی پرونده {{ previewData.summary.unitCount }} واحد
          </UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>
