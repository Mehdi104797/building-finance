<script setup>
const props = defineProps({
  modelValue: { type: Boolean, default: false },
  type: { type: String, default: 'EXPENSE' },
  categories: { type: Array, default: () => [] }
})

const emit = defineEmits(['update:modelValue', 'updated'])
const api = useApi()

const isOpen = computed({
  get: () => props.modelValue,
  set: (v) => emit('update:modelValue', v)
})

const newName = ref('')
const saving = ref(false)
const deletingId = ref(null)
const errorMsg = ref('')
const successMsg = ref('')

async function addCategory() {
  const name = newName.value.trim()
  if (name.length < 2) {
    errorMsg.value = 'نام دسته‌بندی باید حداقل ۲ حرف باشد.'
    return
  }
  saving.value = true
  errorMsg.value = ''
  successMsg.value = ''
  try {
    await api.post('/api/categories', { name, type: props.type })
    newName.value = ''
    successMsg.value = `دسته‌بندی «${name}» اضافه شد.`
    emit('updated')
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    saving.value = false
  }
}

async function removeCategory(cat) {
  deletingId.value = cat.id
  errorMsg.value = ''
  successMsg.value = ''
  try {
    await api.del(`/api/categories/${cat.id}`)
    successMsg.value = `دسته‌بندی «${cat.name}» حذف شد.`
    emit('updated')
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    deletingId.value = null
  }
}
</script>

<template>
  <UModal v-model:open="isOpen" :title="type === 'EXPENSE' ? 'مدیریت دسته‌بندی‌های هزینه' : 'مدیریت دسته‌بندی‌های درآمد'">
    <template #body>
      <div class="space-y-4">
        <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
        <UAlert v-if="successMsg" color="success" :title="successMsg" />

        <div class="flex items-center gap-2">
          <UInput
            v-model="newName"
            placeholder="نام دسته‌بندی جدید (مثلاً سرویس موتورخانه)..."
            class="flex-1"
            @keyup.enter="addCategory"
          />
          <UButton color="primary" icon="i-lucide-plus" :loading="saving" @click="addCategory">
            افزودن
          </UButton>
        </div>

        <div class="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
          <div
            v-for="cat in categories"
            :key="cat.id"
            class="flex items-center justify-between px-3 py-2 text-sm"
          >
            <div class="flex items-center gap-2">
              <span class="font-medium text-slate-800">{{ cat.name }}</span>
              <UBadge v-if="cat.isSystem" size="xs" color="neutral" variant="subtle">پایه</UBadge>
            </div>
            <UButton
              size="xs"
              color="error"
              variant="ghost"
              icon="i-lucide-trash-2"
              :loading="deletingId === cat.id"
              title="حذف دسته‌بندی (در صورت نداشتن تراکنش)"
              @click="removeCategory(cat)"
            />
          </div>
        </div>
        <p class="text-[11px] text-slate-500">
          دسته‌بندی‌هایی که قبلاً در تراکنش‌ها استفاده شده‌اند برای حفظ صحت گزارش‌ها قابل حذف نیستند.
        </p>
      </div>
    </template>
    <template #footer>
      <div class="flex w-full justify-end">
        <UButton color="neutral" variant="outline" @click="isOpen = false">بستن</UButton>
      </div>
    </template>
  </UModal>
</template>
