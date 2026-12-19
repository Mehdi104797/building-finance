<script setup>
import { PERSIAN_MONTHS } from '#shared/constants/index.js'
import { toJalaliParts, todayUtcDateInTehran } from '#shared/utils/jalali.js'

const jToday = toJalaliParts(todayUtcDateInTehran())
const year = ref(jToday.jy)
const month = ref(jToday.jm)

const { data: monthlyRes, refresh, pending } = await useFetch('/api/reports/monthly', {
  query: computed(() => ({ year: year.value, month: month.value }))
})
const { data: unitsRes } = await useFetch('/api/reports/units')

const report = computed(() => monthlyRes.value?.data || null)
const unitRows = computed(() => unitsRes.value?.data || [])
const monthItems = PERSIAN_MONTHS.map((label, idx) => ({ label, value: idx + 1 }))
</script>

<template>
  <div class="space-y-6">
    <SharedPageHeader title="گزارش‌های مالی" description="گزارش ماهانه، تفکیک شارژ از سایر درآمدها و صورت‌حساب واحدها">
      <template #actions>
        <UButton to="/reports/closing" color="primary" icon="i-lucide-lock">
          بستن حساب ماهانه
        </UButton>
      </template>
    </SharedPageHeader>

    <div class="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4">
      <USelect v-model="month" :items="monthItems" class="w-40" />
      <UInput v-model.number="year" type="number" class="w-28" dir="ltr" />
      <UButton icon="i-lucide-refresh-cw" color="neutral" variant="outline" :loading="pending" @click="refresh">
        نمایش گزارش
      </UButton>
    </div>

    <div v-if="report" class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div class="rounded-2xl border border-slate-200 bg-white p-4">
        <div class="text-xs text-slate-500">موجودی ابتدای ماه</div>
        <div class="mt-2 text-lg font-bold"><SharedMoneyDisplay :value="report.openingBalance" /></div>
      </div>
      <div class="rounded-2xl border border-slate-200 bg-white p-4">
        <div class="text-xs text-slate-500">پرداختی واحدها</div>
        <div class="mt-2 text-lg font-bold text-teal-700"><SharedMoneyDisplay :value="report.unitPaymentsTotal" /></div>
      </div>
      <div class="rounded-2xl border border-slate-200 bg-white p-4">
        <div class="text-xs text-slate-500">سایر درآمدها</div>
        <div class="mt-2 text-lg font-bold text-emerald-700"><SharedMoneyDisplay :value="report.miscIncomeTotal" /></div>
      </div>
      <div class="rounded-2xl border border-slate-200 bg-white p-4">
        <div class="text-xs text-slate-500">مجموع هزینه‌ها</div>
        <div class="mt-2 text-lg font-bold text-rose-600"><SharedMoneyDisplay :value="report.totalExpense" /></div>
      </div>
      <div class="rounded-2xl border border-slate-200 bg-white p-4">
        <div class="text-xs text-slate-500">تراز خالص ماه</div>
        <div class="mt-2 text-lg font-bold"><SharedMoneyDisplay :value="report.netPeriodBalance" colorize /></div>
      </div>
      <div class="rounded-2xl border border-slate-200 bg-white p-4">
        <div class="text-xs text-slate-500">موجودی پایان ماه</div>
        <div class="mt-2 text-lg font-bold text-slate-900"><SharedMoneyDisplay :value="report.closingBalance" /></div>
      </div>
      <div class="rounded-2xl border border-slate-200 bg-white p-4">
        <div class="text-xs text-slate-500">هزینه‌های پرداخت‌نشده</div>
        <div class="mt-2 text-lg font-bold text-amber-600"><SharedMoneyDisplay :value="report.unpaidExpensesTotal" /></div>
      </div>
    </div>

    <div v-if="report" class="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div class="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 class="mb-3 text-sm font-bold">هزینه‌ها به تفکیک دسته‌بندی</h3>
        <SharedEmptyState v-if="!report.expensesByCategory?.length" title="هزینه‌ای در این ماه ثبت نشده" />
        <div v-else class="space-y-2">
          <div v-for="c in report.expensesByCategory" :key="c.categoryId" class="flex justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
            <span>{{ c.categoryName }}</span>
            <SharedMoneyDisplay :value="c.amount" />
          </div>
        </div>
      </div>

      <div class="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 class="mb-3 text-sm font-bold">درآمدها به تفکیک دسته‌بندی</h3>
        <SharedEmptyState v-if="!report.incomesByCategory?.length" title="درآمدی در این ماه ثبت نشده" />
        <div v-else class="space-y-2">
          <div v-for="c in report.incomesByCategory" :key="c.categoryId" class="flex justify-between rounded-lg bg-slate-50 px-3 py-2 text-sm">
            <span>{{ c.categoryName }}</span>
            <SharedMoneyDisplay :value="c.amount" />
          </div>
        </div>
      </div>
    </div>

    <div class="rounded-2xl border border-slate-200 bg-white p-5">
      <h3 class="mb-3 text-sm font-bold">وضعیت مالی واحدها</h3>
      <SharedEmptyState v-if="!unitRows.length" title="واحدی ثبت نشده است" />
      <table v-else class="w-full text-right text-sm">
        <thead>
          <tr class="border-b border-slate-200 text-xs text-slate-500">
            <th class="pb-2">واحد</th>
            <th class="pb-2">شارژها</th>
            <th class="pb-2">پرداختی‌ها</th>
            <th class="pb-2">بدهی مالک</th>
            <th class="pb-2">بدهی ساکن</th>
            <th class="pb-2">بستانکاری</th>
          </tr>
        </thead>
        <tbody class="divide-y divide-slate-100">
          <tr v-for="u in unitRows" :key="u.unitId">
            <td class="py-2 font-semibold">واحد {{ u.unitNumber }}</td>
            <td class="py-2"><SharedMoneyDisplay :value="u.total.totalCharges" /></td>
            <td class="py-2 text-teal-700"><SharedMoneyDisplay :value="u.total.totalPaid" /></td>
            <td class="py-2"><SharedMoneyDisplay :value="u.owner.debtAmount" /></td>
            <td class="py-2"><SharedMoneyDisplay :value="u.resident.debtAmount" /></td>
            <td class="py-2 text-teal-700"><SharedMoneyDisplay :value="u.total.creditAmount" /></td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
