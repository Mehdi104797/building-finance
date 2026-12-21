<script setup>
const api = useApi()
const { setCurrency } = useMoneyFormat()

const { data: buildingRes, refresh: refreshBuilding } = await useFetch('/api/building')
const { data: settingsRes, refresh: refreshSettings } = await useFetch('/api/settings')

const saving = ref(false)
const uploading = ref(false)
const msg = ref('')
const errorMsg = ref('')

const buildingForm = reactive({
  name: '',
  address: '',
  floorsCount: 1,
  unitsCount: 0,
  managerName: '',
  managerPhone: '',
  description: ''
})

const displayCurrencySetting = ref('TOMAN')
const receiptFooterNote = ref('')
const apartemanaIbans = ref('IR420610000004001003890980')
const apartemanaKeywords = ref('مکعب هوشمند پویا')

watch(
  buildingRes,
  (res) => {
    const b = res?.data
    if (!b) return
    Object.assign(buildingForm, {
      name: b.name || '',
      address: b.address || '',
      floorsCount: b.floorsCount || 1,
      unitsCount: b.unitsCount || 0,
      managerName: b.managerName || '',
      managerPhone: b.managerPhone || '',
      description: b.description || ''
    })
  },
  { immediate: true }
)

watch(
  settingsRes,
  (res) => {
    const list = res?.data || []
    const curr = list.find((s) => s.key === 'display_currency')?.value
    const footer = list.find((s) => s.key === 'receipt_footer_note')?.value
    const apIbans = list.find((s) => s.key === 'apartemana_ibans')?.value
    const apKw = list.find((s) => s.key === 'apartemana_keywords')?.value
    if (curr) {
      displayCurrencySetting.value = curr
      setCurrency(curr)
    }
    if (footer) receiptFooterNote.value = footer
    if (apIbans) apartemanaIbans.value = apIbans
    if (apKw) apartemanaKeywords.value = apKw
  },
  { immediate: true }
)

async function saveAll() {
  saving.value = true
  msg.value = ''
  errorMsg.value = ''
  try {
    await api.put('/api/building', buildingForm)
    await api.put('/api/settings', {
      settings: [
        { key: 'display_currency', value: displayCurrencySetting.value },
        { key: 'receipt_footer_note', value: receiptFooterNote.value },
        { key: 'apartemana_ibans', value: apartemanaIbans.value },
        { key: 'apartemana_keywords', value: apartemanaKeywords.value }
      ]
    })
    setCurrency(displayCurrencySetting.value)
    msg.value = 'تنظیمات با موفقیت ذخیره شد.'
    await Promise.all([refreshBuilding(), refreshSettings()])
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    saving.value = false
  }
}

async function uploadAsset(kind, event) {
  const file = event?.target?.files?.[0]
  if (!file) return
  uploading.value = true
  errorMsg.value = ''
  msg.value = ''
  try {
    const fd = new FormData()
    fd.append('kind', kind)
    fd.append('file', file)
    await api.post('/api/building/upload-asset', fd)
    msg.value = kind === 'stamp' ? 'تصویر مهر ساختمان ذخیره شد.' : 'تصویر امضای مدیر ذخیره شد.'
    await refreshBuilding()
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    uploading.value = false
  }
}
</script>

<template>
  <div class="space-y-6">
    <SharedPageHeader title="تنظیمات ساختمان و سامانه" description="مشخصات ساختمان، واحد نمایش پول، و تصویر مهر/امضای رسید داخلی" />

    <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
    <UAlert v-if="msg" color="success" :title="msg" />

    <div class="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
      <h3 class="text-sm font-bold">اطلاعات ساختمان</h3>
      <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
        <UFormField label="عنوان ساختمان" required><UInput v-model="buildingForm.name" class="w-full" /></UFormField>
        <UFormField label="نام مدیر ساختمان"><UInput v-model="buildingForm.managerName" class="w-full" /></UFormField>
        <UFormField label="شماره تماس مدیر"><UInput v-model="buildingForm.managerPhone" dir="ltr" class="w-full" /></UFormField>
        <div class="grid grid-cols-2 gap-3">
          <UFormField label="تعداد طبقات"><UInput v-model.number="buildingForm.floorsCount" type="number" min="1" class="w-full" /></UFormField>
          <UFormField label="تعداد واحدها"><UInput v-model.number="buildingForm.unitsCount" type="number" min="0" class="w-full" /></UFormField>
        </div>
      </div>
      <UFormField label="آدرس"><UInput v-model="buildingForm.address" class="w-full" /></UFormField>

      <div class="grid grid-cols-1 gap-4 border-t border-slate-200 pt-4 md:grid-cols-2">
        <UFormField label="واحد نمایش پیش‌فرض مبلغ (ذخیره همیشه ریال)">
          <USelect v-model="displayCurrencySetting" :items="[{ label: 'تومان', value: 'TOMAN' }, { label: 'ریال', value: 'RIAL' }]" class="w-full" />
        </UFormField>
        <UFormField label="متن پانویس رسید داخلی">
          <UInput v-model="receiptFooterNote" class="w-full" />
        </UFormField>
      </div>

      <div class="space-y-3 border-t border-slate-200 pt-4">
        <h4 class="text-xs font-bold text-slate-800">حساب‌ها و درگاه آپارتمانا (گروه نرم‌افزاری مکعب هوشمند پویا)</h4>
        <p class="text-[11px] text-slate-500">
          اگر شماره شبا، کارت، حساب یا نام فرستنده آپارتمانا تغییر کرد، موارد جدید را با کاما یا خط جدید وارد و ذخیره کنید تا در ورود اکسل بانک به‌صورت خودکار تشخیص داده شوند.
        </p>
        <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
          <UFormField label="شماره شبا / کارت / حساب‌ها (هر مورد در یک خط یا با کاما)">
            <UTextarea v-model="apartemanaIbans" dir="ltr" :rows="2" placeholder="IR420610000004001003890980" class="w-full font-mono text-xs" />
          </UFormField>
          <UFormField label="کلیدواژه‌های نام فرستنده / توضیحات">
            <UTextarea v-model="apartemanaKeywords" :rows="2" placeholder="مکعب هوشمند پویا" class="w-full text-xs" />
          </UFormField>
        </div>
      </div>

      <div class="flex justify-end">
        <UButton color="primary" icon="i-lucide-save" :loading="saving" @click="saveAll">
          ذخیره تنظیمات
        </UButton>
      </div>
    </div>

    <!-- مهر و امضای رسید داخلی -->
    <div class="grid grid-cols-1 gap-4 md:grid-cols-2">
      <div class="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <h3 class="text-sm font-bold">تصویر مهر ساختمان (رسید داخلی)</h3>
        <img
          v-if="buildingRes?.data?.stampDocumentId"
          :src="`/api/documents/${buildingRes.data.stampDocumentId}/file`"
          alt="مهر ساختمان"
          class="h-24 rounded-lg border border-slate-200 object-contain p-1"
        >
        <input type="file" accept=".jpg,.jpeg,.png" :disabled="uploading" class="block w-full text-xs" @change="(e) => uploadAsset('stamp', e)">
      </div>

      <div class="rounded-2xl border border-slate-200 bg-white p-5 space-y-3">
        <h3 class="text-sm font-bold">تصویر امضای مدیر (رسید داخلی)</h3>
        <img
          v-if="buildingRes?.data?.signatureDocumentId"
          :src="`/api/documents/${buildingRes.data.signatureDocumentId}/file`"
          alt="امضای مدیر"
          class="h-24 rounded-lg border border-slate-200 object-contain p-1"
        >
        <input type="file" accept=".jpg,.jpeg,.png" :disabled="uploading" class="block w-full text-xs" @change="(e) => uploadAsset('signature', e)">
      </div>
    </div>
  </div>
</template>
