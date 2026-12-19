<script setup>
import { UNIT_PARTY_ROLE_LABELS } from '#shared/constants/index.js'

const api = useApi()
const search = ref('')
const modalOpen = ref(false)
const saving = ref(false)
const errorMsg = ref('')

const { data, pending, refresh } = await useFetch('/api/persons', {
  query: computed(() => ({ search: search.value || undefined, pageSize: 100 }))
})
const persons = computed(() => data.value?.data || [])

const form = reactive({
  fullName: '',
  phone: '',
  secondaryPhone: '',
  description: ''
})

async function createPerson() {
  saving.value = true
  errorMsg.value = ''
  try {
    await api.post('/api/persons', form)
    modalOpen.value = false
    form.fullName = ''
    form.phone = ''
    form.secondaryPhone = ''
    form.description = ''
    await refresh()
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="space-y-5">
    <SharedPageHeader title="مدیریت اشخاص" description="مالکان، ساکنان، مستأجران و نمایندگان واحدها">
      <template #actions>
        <UButton icon="i-lucide-user-plus" color="primary" @click="errorMsg = ''; modalOpen = true">
          افزودن شخص
        </UButton>
      </template>
    </SharedPageHeader>

    <div class="flex items-center gap-3">
      <UInput v-model="search" icon="i-lucide-search" placeholder="جست‌وجوی نام یا شماره تماس..." class="w-full max-w-sm" />
      <UButton icon="i-lucide-refresh-cw" color="neutral" variant="outline" :loading="pending" @click="refresh" />
    </div>

    <SharedEmptyState v-if="!pending && persons.length === 0" icon="i-lucide-users" title="شخصی ثبت نشده است" />

    <div v-else class="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <table class="w-full text-right text-sm">
        <thead>
          <tr class="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
            <th class="px-4 py-3 font-semibold">نام و نام خانوادگی</th>
            <th class="px-4 py-3 font-semibold">شماره تماس</th>
            <th class="px-4 py-3 font-semibold">واحدهای مرتبط فعال</th>
            <th class="px-4 py-3 font-semibold">توضیحات</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="p in persons" :key="p.id" class="hover:bg-slate-50">
            <td class="px-4 py-3 font-medium text-slate-900">{{ p.fullName }}</td>
            <td class="px-4 py-3 tabular-nums text-slate-600">{{ p.phone || '—' }}</td>
            <td class="px-4 py-3 text-xs text-slate-600">
              <span v-if="!p.unitParties?.length">—</span>
              <span v-else>
                {{ p.unitParties.map((u) => `واحد ${u.unit.unitNumber} (${UNIT_PARTY_ROLE_LABELS[u.role]})`).join('، ') }}
              </span>
            </td>
            <td class="px-4 py-3 text-xs text-slate-500">{{ p.description || '—' }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <UModal v-model:open="modalOpen" title="ثبت شخص جدید">
      <template #body>
        <div class="space-y-4">
          <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
          <UFormField label="نام و نام خانوادگی" required>
            <UInput v-model="form.fullName" class="w-full" />
          </UFormField>
          <UFormField label="شماره تماس">
            <UInput v-model="form.phone" dir="ltr" class="w-full" />
          </UFormField>
          <UFormField label="تلفن دوم">
            <UInput v-model="form.secondaryPhone" dir="ltr" class="w-full" />
          </UFormField>
          <UFormField label="توضیحات">
            <UTextarea v-model="form.description" :rows="2" class="w-full" />
          </UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="modalOpen = false">انصراف</UButton>
          <UButton color="primary" :loading="saving" @click="createPerson">ثبت</UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>
