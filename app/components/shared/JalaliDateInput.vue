<script setup>
import { PERSIAN_MONTHS } from '#shared/constants/index.js'
import { toJalaliParts, todayUtcDateInTehran, jalaliMonthLength } from '#shared/utils/jalali.js'
import { normalizeDigitsToLatin, toPersianDigits } from '#shared/utils/money.js'

const props = defineProps({
  modelValue: { type: String, default: '' }, // فرمت خروجی: YYYY/MM/DD شمسی
  disabled: { type: Boolean, default: false }
})

const emit = defineEmits(['update:modelValue'])

const todayParts = toJalaliParts(todayUtcDateInTehran())

const year = ref(todayParts.jy)
const month = ref(todayParts.jm)
const day = ref(todayParts.jd)

function syncFromProp(val) {
  if (!val) return
  const norm = normalizeDigitsToLatin(val).trim()
  const m = norm.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/)
  if (m) {
    year.value = Number(m[1])
    month.value = Number(m[2])
    day.value = Number(m[3])
  }
}

watch(() => props.modelValue, syncFromProp, { immediate: true })

const maxDays = computed(() => jalaliMonthLength(year.value, month.value))

watch([year, month], () => {
  if (day.value > maxDays.value) day.value = maxDays.value
})

const yearItems = computed(() => {
  const list = []
  for (let y = todayParts.jy - 5; y <= todayParts.jy + 2; y++) {
    list.push({ label: toPersianDigits(y), value: y })
  }
  return list
})

const monthItems = computed(() =>
  PERSIAN_MONTHS.map((name, idx) => ({ label: name, value: idx + 1 }))
)

const dayItems = computed(() => {
  const list = []
  for (let d = 1; d <= maxDays.value; d++) {
    list.push({ label: toPersianDigits(d), value: d })
  }
  return list
})

function emitValue() {
  const out = `${year.value}/${String(month.value).padStart(2, '0')}/${String(day.value).padStart(2, '0')}`
  emit('update:modelValue', out)
}

watch([year, month, day], emitValue, { immediate: !props.modelValue })

function setToday() {
  const p = toJalaliParts(todayUtcDateInTehran())
  year.value = p.jy
  month.value = p.jm
  day.value = p.jd
}
</script>

<template>
  <div class="flex items-center gap-1.5">
    <USelect v-model="day" :items="dayItems" :disabled="disabled" class="w-20" />
    <USelect v-model="month" :items="monthItems" :disabled="disabled" class="min-w-28 flex-1" />
    <USelect v-model="year" :items="yearItems" :disabled="disabled" class="w-24" />
    <UButton
      size="xs"
      color="neutral"
      variant="ghost"
      :disabled="disabled"
      title="تاریخ امروز"
      @click="setToday"
    >
      امروز
    </UButton>
  </div>
</template>
