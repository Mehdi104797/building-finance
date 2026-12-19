<script setup>
const props = defineProps({
  modelValue: { type: Boolean, default: false },
  title: { type: String, default: 'تأیید عملیات' },
  description: { type: String, default: 'آیا از انجام این عملیات اطمینان دارید؟' },
  confirmLabel: { type: String, default: 'تأیید' },
  cancelLabel: { type: String, default: 'انصراف' },
  confirmColor: { type: String, default: 'error' },
  loading: { type: Boolean, default: false }
})

const emit = defineEmits(['update:modelValue', 'confirm'])

const isOpen = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v)
})
</script>

<template>
  <UModal v-model:open="isOpen" :title="title" :description="description">
    <template #footer>
      <div class="flex w-full items-center justify-end gap-2">
        <UButton color="neutral" variant="outline" :disabled="loading" @click="isOpen = false">
          {{ cancelLabel }}
        </UButton>
        <UButton :color="confirmColor" :loading="loading" @click="emit('confirm')">
          {{ confirmLabel }}
        </UButton>
      </div>
    </template>
  </UModal>
</template>
