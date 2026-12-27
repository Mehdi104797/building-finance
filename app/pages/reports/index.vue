<script setup>
import { PERSIAN_MONTHS } from '#shared/constants/index.js'
import { toJalaliParts, todayUtcDateInTehran } from '#shared/utils/jalali.js'

const jToday = toJalaliParts(todayUtcDateInTehran())
const year = ref(jToday.jy)
const month = ref(jToday.jm)

const { data: monthlyRes, refresh: refreshMonthly, pending } = await useFetch('/api/reports/monthly', {
  query: computed(() => ({ year: year.value, month: month.value }))
})
const { data: yearlyRes, refresh: refreshYearly } = await useFetch('/api/reports/yearly', {
  query: computed(() => ({ year: year.value }))
})
const { data: debtsRes, refresh: refreshDebts } = await useFetch('/api/debts')
const { data: unitsRes } = await useFetch('/api/reports/units')

async function refreshAll() {
  await Promise.all([refreshMonthly(), refreshYearly(), refreshDebts()])
}

const report = computed(() => monthlyRes.value?.data || null)
const yearlyMonths = computed(() => yearlyRes.value?.data?.months || [])
const unitRows = computed(() => unitsRes.value?.data || [])
const monthItems = PERSIAN_MONTHS.map((label, idx) => ({ label, value: idx + 1 }))

// نمودار ۱: مقایسه ورودی و خروجی ماه
const monthlyComparisonBars = computed(() => {
  if (!report.value) return []
  return [
    { label: 'واریزی واحدها', value: report.value.unitPaymentsTotal || '0', color: '#0f766e' },
    { label: 'سایر درآمدها', value: report.value.miscIncomeTotal || '0', color: '#059669' },
    { label: 'مجموع هزینه‌ها', value: report.value.totalExpense || '0', color: '#e11d48' }
  ]
})

// نمودار ۲: سهم هزینه‌ها به تفکیک دسته‌بندی
const expenseDonutItems = computed(() =>
  (report.value?.expensesByCategory || []).map((c) => ({
    label: c.categoryName,
    value: c.amount
  }))
)

// نمودار ۳: ترکیب ورودی‌های ساختمان
const incomeCompositionItems = computed(() => {
  if (!report.value) return []
  return [
    { label: 'واریزی واحدها', value: report.value.unitPaymentsTotal || '0', color: '#0f766e' },
    { label: 'سایر درآمدها', value: report.value.miscIncomeTotal || '0', color: '#059669' }
  ]
})

// نمودار ۴: ۱۰ واحد پُربدهکار (از آخرین اکسل آپارتمانا)
const topDebtors = computed(() => {
  const list = [...(debtsRes.value?.data?.records || [])]
  list.sort((a, b) => {
    const va = BigInt(a.totalDebt || 0)
    const vb = BigInt(b.totalDebt || 0)
    return vb > va ? 1 : (vb < va ? -1 : 0)
  })
  return list.slice(0, 10)
})

const maxDebtorTotal = computed(() => {
  let max = 0
  for (const d of topDebtors.value) {
    const sum = Number(BigInt(d.residentDebt || 0) + BigInt(d.ownerDebt || 0))
    if (sum > max) max = sum
  }
  return max
})

function pctOfMax(val, max) {
  const n = Number(BigInt(val || 0))
  if (!max || n <= 0) return 0
  return Math.max(1, (n / max) * 100)
}

// نمودار ۵: روند ۱۲ ماهه سال انتخاب‌شده
const yearlyMax = computed(() => {
  let max = 0
  for (const m of yearlyMonths.value) {
    const inc = Number(BigInt(m.income || 0))
    const exp = Number(BigInt(m.expense || 0))
    if (inc > max) max = inc
    if (exp > max) max = exp
  }
  return max
})
</script>

<template>
  <div class="space-y-6">
    <SharedPageHeader title="گزارش‌های مالی" description="نمایش تصویری و نموداری واریزی‌ها، درآمدها، هزینه‌ها و بیشترین بدهکاران">
      <template #actions>
        <UButton to="/reports/closing" color="primary" icon="i-lucide-lock">
          بستن حساب ماهانه
        </UButton>
      </template>
    </SharedPageHeader>

    <div class="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4">
      <USelect v-model="month" :items="monthItems" class="w-40" />
      <UInput v-model.number="year" type="number" class="w-28" dir="ltr" />
      <UButton icon="i-lucide-refresh-cw" color="neutral" variant="outline" :loading="pending" @click="refreshAll">
        نمایش گزارش
      </UButton>
    </div>

    <!-- کارت‌های خلاصه ماه -->
    <div v-if="report" class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div class="rounded-2xl border border-slate-200 bg-white p-4">
        <div class="text-xs text-slate-700">موجودی ابتدای ماه</div>
        <div class="mt-2 text-lg font-bold"><SharedMoneyDisplay :value="report.openingBalance" /></div>
      </div>
      <div class="rounded-2xl border border-teal-200 bg-teal-50 p-4">
        <div class="text-xs text-teal-800">واریزی واحدها</div>
        <div class="mt-2 text-lg font-bold text-teal-900"><SharedMoneyDisplay :value="report.unitPaymentsTotal" /></div>
      </div>
      <div class="rounded-2xl border border-slate-200 bg-white p-4">
        <div class="text-xs text-slate-700">سایر درآمدها</div>
        <div class="mt-2 text-lg font-bold text-emerald-700"><SharedMoneyDisplay :value="report.miscIncomeTotal" /></div>
      </div>
      <div class="rounded-2xl border border-rose-200 bg-rose-50 p-4">
        <div class="text-xs text-rose-800">مجموع هزینه‌ها</div>
        <div class="mt-2 text-lg font-bold text-rose-900"><SharedMoneyDisplay :value="report.totalExpense" /></div>
      </div>
      <div class="rounded-2xl border border-slate-200 bg-white p-4">
        <div class="text-xs text-slate-700">تراز خالص ماه</div>
        <div class="mt-2 text-lg font-bold"><SharedMoneyDisplay :value="report.netPeriodBalance" colorize /></div>
      </div>
      <div class="rounded-2xl border border-slate-200 bg-white p-4">
        <div class="text-xs text-slate-700">موجودی پایان ماه</div>
        <div class="mt-2 text-lg font-bold text-slate-900"><SharedMoneyDisplay :value="report.closingBalance" /></div>
      </div>
      <div class="rounded-2xl border border-amber-200 bg-amber-50 p-4">
        <div class="text-xs text-amber-800">هزینه‌های پرداخت‌نشده</div>
        <div class="mt-2 text-lg font-bold text-amber-900"><SharedMoneyDisplay :value="report.unpaidExpensesTotal" /></div>
      </div>
    </div>

    <!-- نمودار ۱ و ۳: مقایسه ماهانه + ترکیب ورودی‌ها -->
    <div v-if="report" class="grid grid-cols-1 gap-4 lg:grid-cols-2">
      <div class="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 class="mb-3 text-sm font-bold text-slate-900">مقایسه ورودی و خروجی ماه ({{ monthItems[month - 1]?.label }} {{ year }})</h3>
        <ReportsBarComparisonChart
          :bars="monthlyComparisonBars"
          empty-text="تراکنشی در این ماه ثبت نشده است"
        />
      </div>

      <div class="rounded-2xl border border-slate-200 bg-white p-5">
        <h3 class="mb-3 text-sm font-bold text-slate-900">ترکیب ورودی‌های ماه (واریزی vs سایر درآمدها)</h3>
        <ReportsDonutChart
          :items="incomeCompositionItems"
          center-label="کل ورودی"
          empty-text="ورودی مالی در این ماه ثبت نشده است"
        />
      </div>
    </div>

    <!-- نمودار ۲: سهم هزینه‌ها به تفکیک دسته‌بندی -->
    <div v-if="report" class="rounded-2xl border border-slate-200 bg-white p-5">
      <h3 class="mb-4 text-sm font-bold text-slate-900">سهم هزینه‌ها به تفکیک دسته‌بندی ({{ monthItems[month - 1]?.label }} {{ year }})</h3>
      <ReportsDonutChart
        :items="expenseDonutItems"
        center-label="کل هزینه"
        empty-text="هزینه‌ای در این ماه ثبت نشده است"
      />
    </div>

    <!-- نمودار ۵: روند ۱۲ ماهه سال -->
    <div class="rounded-2xl border border-slate-200 bg-white p-5">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 class="text-sm font-bold text-slate-900">روند ورودی و هزینه در ۱۲ ماه سال {{ year }}</h3>
        <div class="flex items-center gap-4 text-xs text-slate-700">
          <span class="inline-flex items-center gap-1.5">
            <span class="h-2.5 w-2.5 rounded-sm bg-teal-700" />
            ورودی (واریزی + درآمد)
          </span>
          <span class="inline-flex items-center gap-1.5">
            <span class="h-2.5 w-2.5 rounded-sm bg-rose-600" />
            هزینه‌ها
          </span>
        </div>
      </div>

      <SharedEmptyState v-if="yearlyMax <= 0" icon="i-lucide-bar-chart-3" title="تراکنشی در این سال ثبت نشده است" />
      <div v-else class="overflow-x-auto">
        <div class="flex h-52 min-w-[640px] items-end justify-between gap-2 border-b border-slate-200 px-2 pt-4 pb-2">
          <div
            v-for="m in yearlyMonths"
            :key="m.month"
            class="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
          >
            <div class="flex h-full w-full items-end justify-center gap-1">
              <div
                class="w-3 rounded-t bg-teal-700 transition-all duration-300"
                :style="{ height: `${pctOfMax(m.income, yearlyMax)}%` }"
                :title="`ورودی ${m.label}: ${Number(BigInt(m.income || 0)).toLocaleString('fa-IR')} ریال`"
              />
              <div
                class="w-3 rounded-t bg-rose-600 transition-all duration-300"
                :style="{ height: `${pctOfMax(m.expense, yearlyMax)}%` }"
                :title="`هزینه ${m.label}: ${Number(BigInt(m.expense || 0)).toLocaleString('fa-IR')} ریال`"
              />
            </div>
            <span class="text-[11px] font-medium text-slate-700">{{ m.label }}</span>
          </div>
        </div>
      </div>
    </div>

    <!-- نمودار ۴: ۱۰ واحد پُربدهکار از آخرین اکسل آپارتمانا -->
    <div class="rounded-2xl border border-slate-200 bg-white p-5">
      <div class="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 class="text-sm font-bold text-slate-900">۱۰ واحد پُربدهکار (بر اساس آخرین اکسل آپارتمانا)</h3>
          <div class="mt-1 flex items-center gap-4 text-xs text-slate-700">
            <span class="inline-flex items-center gap-1.5">
              <span class="h-2.5 w-2.5 rounded-sm bg-amber-500" />
              بدهی ساکن
            </span>
            <span class="inline-flex items-center gap-1.5">
              <span class="h-2.5 w-2.5 rounded-sm bg-slate-600" />
              بدهی مالک
            </span>
          </div>
        </div>
        <UButton to="/debts" size="xs" color="neutral" variant="outline" icon="i-lucide-folder-open">
          مشاهده پرونده کامل بدهی‌ها
        </UButton>
      </div>

      <SharedEmptyState v-if="topDebtors.length === 0" icon="i-lucide-file-warning" title="هنوز فایل بدهی آپارتمانا بارگذاری نشده است" />
      <div v-else class="space-y-3">
        <div v-for="d in topDebtors" :key="d.id" class="space-y-1">
          <div class="flex items-center justify-between text-xs">
            <span class="font-bold text-slate-900">{{ d.unitLabel || `واحد ${d.unitNumber}` }}</span>
            <span class="font-bold text-rose-700"><SharedMoneyDisplay :value="d.totalDebt" /></span>
          </div>
          <div class="flex h-4 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              v-if="BigInt(d.residentDebt || 0) > 0n"
              class="h-full bg-amber-500 transition-all duration-300"
              :style="{ width: `${pctOfMax(d.residentDebt, maxDebtorTotal)}%` }"
              :title="`بدهی ساکن: ${Number(BigInt(d.residentDebt)).toLocaleString('fa-IR')} ریال`"
            />
            <div
              v-if="BigInt(d.ownerDebt || 0) > 0n"
              class="h-full bg-slate-600 transition-all duration-300"
              :style="{ width: `${pctOfMax(d.ownerDebt, maxDebtorTotal)}%` }"
              :title="`بدهی مالک: ${Number(BigInt(d.ownerDebt)).toLocaleString('fa-IR')} ریال`"
            />
          </div>
        </div>
      </div>
    </div>

    <!-- جدول خلاصه مالی واحدها -->
    <div v-if="unitRows.length" class="rounded-2xl border border-slate-200 bg-white p-5">
      <h3 class="mb-3 text-sm font-bold text-slate-900">خلاصه واریزی‌های ثبت‌شده واحدها</h3>
      <div class="overflow-x-auto">
        <table class="w-full text-right text-sm">
          <thead>
            <tr class="border-b border-slate-200 text-xs text-slate-700">
              <th class="pb-2">واحد</th>
              <th class="pb-2">جمع واریزی‌ها</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-for="u in unitRows.filter((x) => BigInt(x.total.totalPaid || 0) > 0n)" :key="u.unitId">
              <td class="py-2 font-semibold">واحد {{ u.unitNumber }}</td>
              <td class="py-2 text-teal-700"><SharedMoneyDisplay :value="u.total.totalPaid" /></td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </div>
</template>
