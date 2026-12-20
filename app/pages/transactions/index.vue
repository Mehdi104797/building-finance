<script setup>
import { TRANSACTION_TYPE_LABELS, TRANSACTION_STATUS_LABELS } from '#shared/constants/index.js'
import { formatJalali } from '#shared/utils/jalali.js'

const api = useApi()
const search = ref('')
const typeFilter = ref('ALL')
const statusFilter = ref('ALL')

const { data, pending, refresh } = await useFetch('/api/transactions', {
  query: computed(() => ({
    search: search.value || undefined,
    type: typeFilter.value !== 'ALL' ? typeFilter.value : undefined,
    status: statusFilter.value !== 'ALL' ? statusFilter.value : undefined,
    pageSize: 100
  }))
})

const transactions = computed(() => data.value?.data || [])
const typeItems = [{ label: 'همه انواع', value: 'ALL' }, ...Object.entries(TRANSACTION_TYPE_LABELS).map(([value, label]) => ({ value, label }))]
const statusItems = [{ label: 'همه وضعیت‌ها', value: 'ALL' }, ...Object.entries(TRANSACTION_STATUS_LABELS).map(([value, label]) => ({ value, label }))]

const voidModal = ref(false)
const voidTarget = ref(null)
const voidReason = ref('')
const saving = ref(false)
const errorMsg = ref('')

async function confirmVoid() {
  if (!voidTarget.value) return
  saving.value = true
  errorMsg.value = ''
  try {
    await api.post(`/api/transactions/${voidTarget.value.id}/void`, { reason: voidReason.value })
    voidModal.value = false
    voidReason.value = ''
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
    <SharedPageHeader title="گردش مالی (دفتر کل مرکزی)" description="تمام تراکنش‌های ثبت‌شده؛ تراکنش‌های قطعی حذف یا ویرایش مستقیم نمی‌شوند" />

    <div class="flex flex-wrap items-center gap-3">
      <UInput v-model="search" icon="i-lucide-search" placeholder="جست‌وجو شماره، شرح یا پیگیری..." class="w-64" />
      <USelect v-model="typeFilter" :items="typeItems" class="w-44" />
      <USelect v-model="statusFilter" :items="statusItems" class="w-44" />
      <UButton icon="i-lucide-refresh-cw" color="neutral" variant="outline" size="sm" :loading="pending" @click="refresh" />
    </div>

    <SharedEmptyState v-if="!pending && transactions.length === 0" icon="i-lucide-arrow-left-right" title="تراکنشی یافت نشد" />

    <div v-else class="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
      <table class="w-full text-right text-sm">
        <thead>
          <tr class="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
            <th class="px-4 py-3">شماره</th>
            <th class="px-4 py-3">نوع</th>
            <th class="px-4 py-3">عنوان</th>
            <th class="px-4 py-3">حساب</th>
            <th class="px-4 py-3">تاریخ</th>
            <th class="px-4 py-3">وضعیت</th>
            <th class="px-4 py-3 text-left">مبلغ</th>
            <th class="px-4 py-3">ابطال</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="t in transactions" :key="t.id" class="hover:bg-slate-50" :class="t.status === 'VOIDED' ? 'opacity-55 line-through' : ''">
            <td class="px-4 py-2.5 text-xs tabular-nums">{{ t.transactionNumber }}</td>
            <td class="px-4 py-2.5 text-xs">{{ TRANSACTION_TYPE_LABELS[t.type] }}</td>
            <td class="px-4 py-2.5 font-medium">{{ t.title }}</td>
            <td class="px-4 py-2.5 text-xs">
              <span v-if="t.transfer">{{ t.transfer.fromAccount.title }} ← {{ t.transfer.toAccount.title }}</span>
              <span v-else>{{ t.account?.title || '—' }}</span>
            </td>
            <td class="px-4 py-2.5 text-xs tabular-nums">{{ formatJalali(t.occurredAt) }}</td>
            <td class="px-4 py-2.5">
              <UBadge size="xs" :color="t.status === 'POSTED' ? 'success' : (t.status === 'VOIDED' ? 'error' : 'warning')" variant="subtle">
                {{ TRANSACTION_STATUS_LABELS[t.status] }}
              </UBadge>
            </td>
            <td class="px-4 py-2.5 text-left font-semibold"><SharedMoneyDisplay :value="t.amount" /></td>
            <td class="px-4 py-2.5">
              <UButton
                v-if="t.status === 'POSTED' && t.fiscalPeriod?.status !== 'CLOSED'"
                size="xs"
                color="error"
                variant="ghost"
                @click="voidTarget = t; errorMsg = ''; voidModal = true"
              >
                ابطال
              </UButton>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <UModal v-model:open="voidModal" title="ابطال تراکنش مالی">
      <template #body>
        <div class="space-y-3">
          <UAlert color="warning" variant="subtle" description="در دوره باز، ابطال باعث خروج تراکنش از محاسبات و آزادسازی تخصیص‌های آن می‌شود. این عملیات قابل بازگشت نیست." />
          <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
          <UFormField label="دلیل ابطال" required>
            <UTextarea v-model="voidReason" placeholder="مثال: ثبت اشتباه مبلغ" :rows="3" class="w-full" />
          </UFormField>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="voidModal = false">انصراف</UButton>
          <UButton color="error" :loading="saving" @click="confirmVoid">تأیید ابطال</UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>
