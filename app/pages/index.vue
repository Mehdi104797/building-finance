<script setup>
import { TRANSACTION_TYPE_LABELS, TRANSACTION_STATUS_LABELS } from '../../shared/constants/index.js'
import { formatJalali } from '../../shared/utils/jalali.js'

const { data: health } = await useFetch('/api/health', { key: 'dash-health' })
const { data: dashboard, pending, refresh, error } = await useFetch('/api/reports/dashboard', {
  key: 'dash-summary'
})
const { data: pinnedNotesRes } = await useFetch('/api/notes', {
  key: 'dash-pinned-notes',
  query: { pinnedOrUrgent: 'true', pageSize: 5 }
})
const pinnedNotes = computed(() => pinnedNotesRes.value?.data || [])

const summary = computed(() => dashboard.value?.data || null)
const dbConnected = computed(() => health.value?.data?.database?.connected === true)

const kpiCards = computed(() => {
  if (!summary.value) return []
  return [
    { label: 'موجودی فعلی کل', value: summary.value.totalBalance, icon: 'i-lucide-landmark', colorize: false },
    { label: 'درآمد ماه جاری', value: summary.value.monthTotalIncome, icon: 'i-lucide-trending-up', colorize: false },
    { label: 'هزینه ماه جاری', value: summary.value.monthExpense, icon: 'i-lucide-wallet', colorize: false },
    { label: 'تراز مالی ماه جاری', value: summary.value.monthNetBalance, icon: 'i-lucide-scale', colorize: true },
    { label: 'مجموع بدهی واحدها', value: summary.value.totalDebt, icon: 'i-lucide-alert-circle', colorize: false },
    { label: 'مجموع بستانکاری واحدها', value: summary.value.totalCredit, icon: 'i-lucide-check-circle-2', colorize: false }
  ]
})
</script>

<template>
  <div class="space-y-6">
    <UAlert
      v-if="!dbConnected"
      color="warning"
      icon="i-lucide-database-zap"
      title="اتصال به دیتابیس PostgreSQL برقرار نیست"
      :description="health?.data?.database?.message || 'لطفاً PostgreSQL 16 را نصب و روشن کرده و DATABASE_URL را در فایل .env تنظیم کنید.'"
    />

    <div v-else class="flex flex-wrap items-center justify-between gap-3">
      <div>
        <h2 class="text-lg font-bold text-slate-900">خلاصه وضعیت مالی</h2>
        <p class="text-xs text-slate-500">
          دوره جاری: {{ summary?.currentPeriodTitle || '...' }} — تمام ارقام مستقیم از PostgreSQL محاسبه می‌شوند.
        </p>
      </div>
      <UButton
        icon="i-lucide-refresh-cw"
        color="neutral"
        variant="outline"
        size="sm"
        :loading="pending"
        @click="refresh"
      >
        به‌روزرسانی
      </UButton>
    </div>

    <div v-if="error && dbConnected" class="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">
      خطا در دریافت اطلاعات داشبورد. مطمئن شوید Migration و Seed دیتابیس اجرا شده‌اند.
    </div>

    <div v-if="summary" class="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
      <div
        v-for="card in kpiCards"
        :key="card.label"
        class="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        <div class="flex items-center justify-between">
          <span class="text-xs font-medium text-slate-500">{{ card.label }}</span>
          <div class="flex h-9 w-9 items-center justify-center rounded-xl bg-slate-100 text-teal-700">
            <UIcon :name="card.icon" class="h-4.5 w-4.5" />
          </div>
        </div>
        <div class="mt-3 text-xl font-bold text-slate-900">
          <SharedMoneyDisplay :value="card.value" :colorize="card.colorize" />
        </div>
      </div>
    </div>

    <div v-if="summary" class="grid grid-cols-1 gap-4 lg:grid-cols-3">
      <div class="rounded-2xl border border-slate-200 bg-white p-5 lg:col-span-2">
        <div class="mb-4 flex items-center justify-between">
          <h3 class="text-sm font-bold text-slate-900">آخرین تراکنش‌ها</h3>
          <UButton to="/transactions" size="xs" variant="link" color="primary">مشاهده همه</UButton>
        </div>

        <SharedEmptyState
          v-if="!summary.recentTransactions?.length"
          icon="i-lucide-arrow-left-right"
          title="هنوز تراکنشی ثبت نشده است"
          description="با ثبت اولین پرداخت واحد، هزینه یا درآمد، گردش مالی اینجا نمایش داده می‌شود."
        />

        <div v-else class="overflow-x-auto">
          <table class="w-full text-right text-sm">
            <thead>
              <tr class="border-b border-slate-200 text-xs text-slate-500">
                <th class="pb-2 font-medium">شماره</th>
                <th class="pb-2 font-medium">شرح</th>
                <th class="pb-2 font-medium">نوع</th>
                <th class="pb-2 font-medium">تاریخ</th>
                <th class="pb-2 font-medium">وضعیت</th>
                <th class="pb-2 text-left font-medium">مبلغ</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100">
              <tr v-for="tx in summary.recentTransactions" :key="tx.id" class="hover:bg-slate-50">
                <td class="py-2.5 text-xs tabular-nums text-slate-500">{{ tx.transactionNumber }}</td>
                <td class="py-2.5 font-medium text-slate-800">{{ tx.title }}</td>
                <td class="py-2.5 text-xs text-slate-600">{{ TRANSACTION_TYPE_LABELS[tx.type] || tx.type }}</td>
                <td class="py-2.5 text-xs tabular-nums text-slate-500">{{ formatJalali(tx.occurredAt) }}</td>
                <td class="py-2.5">
                  <UBadge
                    size="xs"
                    :color="tx.status === 'POSTED' ? 'success' : (tx.status === 'UNPAID' ? 'warning' : 'neutral')"
                    variant="subtle"
                  >
                    {{ TRANSACTION_STATUS_LABELS[tx.status] || tx.status }}
                  </UBadge>
                </td>
                <td class="py-2.5 text-left">
                  <SharedMoneyDisplay :value="tx.amount" />
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      <div class="space-y-4">
        <div class="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 class="mb-3 text-sm font-bold text-slate-900">موجودی حساب‌ها و صندوق</h3>
          <div class="space-y-2.5">
            <div
              v-for="acc in summary.accountBalances"
              :key="acc.id"
              class="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5 text-sm"
            >
              <span class="text-slate-700">{{ acc.title }}</span>
              <SharedMoneyDisplay :value="acc.balance" />
            </div>
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div class="rounded-2xl border border-slate-200 bg-white p-4">
            <div class="text-xs text-slate-500">رسیدهای صادرشده</div>
            <div class="mt-1 text-2xl font-bold tabular-nums text-slate-900">
              {{ summary.issuedReceiptsCount }}
            </div>
          </div>
          <div class="rounded-2xl border border-slate-200 bg-white p-4">
            <div class="text-xs text-slate-500">هزینه‌های پرداخت‌نشده</div>
            <div class="mt-1 text-2xl font-bold tabular-nums text-amber-600">
              {{ summary.unpaidExpensesCount }}
            </div>
          </div>
        </div>

        <div class="rounded-2xl border border-slate-200 bg-white p-5">
          <div class="mb-3 flex items-center justify-between">
            <h3 class="text-sm font-bold text-slate-900">یادآورها و کارهای فوری</h3>
            <UButton to="/notes" size="xs" variant="link" color="primary">دفترچه مدیریت</UButton>
          </div>
          <div v-if="pinnedNotes.length === 0" class="text-xs text-slate-400">
            مورد فوری یا پین‌شده‌ای ثبت نشده است.
          </div>
          <div v-else class="space-y-2">
            <NuxtLink
              v-for="n in pinnedNotes"
              :key="n.id"
              to="/notes"
              class="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-xs hover:bg-slate-100"
            >
              <span class="truncate font-medium text-slate-800">{{ n.title }}</span>
              <UBadge size="xs" :color="n.priority === 'URGENT' ? 'error' : 'primary'" variant="subtle">
                {{ n.priority === 'URGENT' ? 'فوری' : 'پین' }}
              </UBadge>
            </NuxtLink>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
