<script setup>
const props = defineProps({
  value: { type: [String, Number, BigInt], default: null },
  currency: { type: String, default: '' },
  withUnit: { type: Boolean, default: true },
  colorize: { type: Boolean, default: false }
})

const { format } = useMoneyFormat()

const formatted = computed(() => {
  if (props.value === null || props.value === undefined || props.value === '') return '-'
  return format(props.value, {
    currency: props.currency || undefined,
    withUnit: props.withUnit
  })
})

const colorClass = computed(() => {
  if (!props.colorize || props.value === null || props.value === undefined || props.value === '') return ''
  try {
    const big = BigInt(props.value)
    if (big > 0n) return 'text-teal-700'
    if (big < 0n) return 'text-rose-600'
  } catch {
    return ''
  }
  return 'text-slate-600'
})
</script>

<template>
  <span class="tabular-nums font-medium" :class="colorClass" dir="rtl">{{ formatted }}</span>
</template>
