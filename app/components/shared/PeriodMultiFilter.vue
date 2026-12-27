<script setup>
const props = defineProps({
  modelValue: { type: Array, default: () => [] },
  periods: { type: Array, default: () => [] }
})

const emit = defineEmits(['update:modelValue'])

const items = computed(() =>
  props.periods.map((p) => ({
    label: p.title,
    value: p.id
  }))
)

const selected = computed({
  get: () => props.modelValue,
  set: (val) => emit('update:modelValue', Array.isArray(val) ? val : (val ? [val] : []))
})

const buttonLabel = computed(() => {
  const count = props.modelValue.length
  if (count === 0) return 'همه ماه‌ها'
  if (count === 1) {
    return props.periods.find((p) => p.id === props.modelValue[0])?.title || '۱ ماه'
  }
  return `${count} ماه انتخاب‌شده`
})

function clearAll() {
  emit('update:modelValue', [])
}
</script>

<template>
  <div class="flex items-center gap-1.5">
    <USelectMenu
      v-model="selected"
      :items="items"
      value-key="value"
      label-key="label"
      multiple
      :placeholder="buttonLabel"
      :search-input="{ placeholder: 'جست‌وجوی ماه...' }"
      class="w-56"
    >
      <template #default>
        <span class="truncate text-sm">{{ buttonLabel }}</span>
      </template>
    </USelectMenu>
    <UButton
      v-if="modelValue.length > 0"
      size="xs"
      color="neutral"
      variant="ghost"
      icon="i-lucide-x"
      title="نمایش همه ماه‌ها"
      @click="clearAll"
    >
      همه
    </UButton>
  </div>
</template>
