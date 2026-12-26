<script setup>
defineProps({
  icon: { type: String, default: 'i-lucide-inbox' },
  title: { type: String, default: 'اطلاعاتی ثبت نشده است' },
  description: { type: String, default: '' }
})
</script>

<template>
  <div class="flex flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-white px-6 py-12 text-center">
    <div class="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-700">
      <UIcon :name="icon" class="h-6 w-6" />
    </div>
    <h3 class="mt-4 text-sm font-semibold text-slate-800">{{ title }}</h3>
    <p v-if="description" class="mt-1 max-w-md text-xs text-slate-700">{{ description }}</p>
    <div v-if="$slots.action" class="mt-5">
      <slot name="action" />
    </div>
  </div>
</template>
