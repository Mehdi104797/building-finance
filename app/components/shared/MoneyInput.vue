<script setup>
import { normalizeDigitsToLatin, addThousandsSeparator, amountToPersianWords } from '#shared/utils/money.js'

const props = defineProps({
  modelValue: { type: [String, Number, BigInt], default: '' },
  placeholder: { type: String, default: 'مبلغ را وارد کنید' },
  disabled: { type: Boolean, default: false },
  showWords: { type: Boolean, default: true }
})

const emit = defineEmits(['update:modelValue'])
const { displayCurrency } = useMoneyFormat()

// نمایش به واحد فعال (تومان یا ریال) با حفظ مقدار مدل به صورت رشته ریال صحیح (BigInt)
const inputText = ref('')

watch(
  () => [props.modelValue, displayCurrency.value],
  ([val, curr]) => {
    if (val === null || val === undefined || val === '') {
      inputText.value = ''
      return
    }
    try {
      const rial = BigInt(String(val).replace(/[^\d-]/g, '') || '0')
      const displayVal = curr === 'TOMAN' ? rial / 10n : rial
      inputText.value = displayVal > 0n ? addThousandsSeparator(displayVal) : ''
    } catch {
      inputText.value = ''
    }
  },
  { immediate: true }
)

function onInput(event) {
  const raw = typeof event === 'string' ? event : (event?.target?.value ?? '')
  const digits = normalizeDigitsToLatin(raw).replace(/[^\d]/g, '')
  if (!digits) {
    inputText.value = ''
    emit('update:modelValue', '')
    return
  }
  const big = BigInt(digits)
  inputText.value = addThousandsSeparator(big)
  const rial = displayCurrency.value === 'TOMAN' ? big * 10n : big
  emit('update:modelValue', rial.toString())
}

const wordsPreview = computed(() => {
  if (!props.showWords || !props.modelValue) return ''
  try {
    const rial = BigInt(props.modelValue)
    if (rial <= 0n) return ''
    return amountToPersianWords(rial, displayCurrency.value)
  } catch {
    return ''
  }
})
</script>

<template>
  <div class="space-y-1">
    <div class="relative">
      <UInput
        :model-value="inputText"
        :placeholder="placeholder"
        :disabled="disabled"
        dir="ltr"
        class="w-full"
        :ui="{ base: 'text-left tabular-nums pl-16' }"
        @update:model-value="onInput"
      />
      <span class="pointer-events-none absolute inset-y-0 left-3 flex items-center text-xs font-medium text-slate-500">
        {{ displayCurrency === 'TOMAN' ? 'تومان' : 'ریال' }}
      </span>
    </div>
    <p v-if="wordsPreview" class="text-[11px] text-teal-700">{{ wordsPreview }}</p>
  </div>
</template>
