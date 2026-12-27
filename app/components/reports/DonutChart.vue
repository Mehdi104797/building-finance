<script setup>
const props = defineProps({
  items: { type: Array, default: () => [] }, // [{ label, value: string|bigint|number, color? }]
  emptyText: { type: String, default: 'داده‌ای برای نمایش وجود ندارد' },
  centerLabel: { type: String, default: 'جمع کل' }
})

const PALETTE = [
  '#0f766e',
  '#e11d48',
  '#d97706',
  '#2563eb',
  '#7c3aed',
  '#059669',
  '#db2777',
  '#0891b2',
  '#64748b'
]

const totalBig = computed(() =>
  props.items.reduce((acc, it) => {
    const v = BigInt(it.value || 0)
    return v > 0n ? acc + v : acc
  }, 0n)
)

const segments = computed(() => {
  const total = Number(totalBig.value)
  if (!total || total <= 0) return []
  const radius = 58
  const circumference = 2 * Math.PI * radius
  let offset = 0

  return props.items
    .filter((it) => Number(BigInt(it.value || 0)) > 0)
    .map((it, idx) => {
      const num = Number(BigInt(it.value || 0))
      const ratio = num / total
      const dash = ratio * circumference
      const seg = {
        label: it.label,
        value: String(it.value || 0),
        color: it.color || PALETTE[idx % PALETTE.length],
        percent: Math.round(ratio * 1000) / 10,
        dashArray: `${dash} ${circumference}`,
        dashOffset: -offset
      }
      offset += dash
      return seg
    })
})
</script>

<template>
  <div>
    <SharedEmptyState v-if="segments.length === 0" icon="i-lucide-pie-chart" :title="emptyText" />
    <div v-else class="flex flex-col items-center gap-5 sm:flex-row sm:items-center">
      <div class="relative h-44 w-44 shrink-0">
        <svg viewBox="0 0 150 150" class="h-full w-full -rotate-90">
          <circle
            cx="75"
            cy="75"
            r="58"
            fill="none"
            stroke="currentColor"
            stroke-width="20"
            class="text-slate-100"
          />
          <circle
            v-for="(seg, idx) in segments"
            :key="idx"
            cx="75"
            cy="75"
            r="58"
            fill="none"
            :stroke="seg.color"
            stroke-width="20"
            :stroke-dasharray="seg.dashArray"
            :stroke-dashoffset="seg.dashOffset"
            class="transition-all duration-300"
          />
        </svg>
        <div class="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-3 text-center">
          <span class="text-[10px] text-slate-700">{{ centerLabel }}</span>
          <span class="mt-0.5 text-xs font-bold text-slate-900">
            <SharedMoneyDisplay :value="totalBig.toString()" />
          </span>
        </div>
      </div>

      <div class="w-full min-w-0 flex-1 space-y-2">
        <div
          v-for="(seg, idx) in segments"
          :key="idx"
          class="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-3 py-1.5 text-xs"
        >
          <div class="flex min-w-0 items-center gap-2">
            <span class="h-2.5 w-2.5 shrink-0 rounded-full" :style="{ backgroundColor: seg.color }" />
            <span class="truncate font-medium text-slate-800">{{ seg.label }}</span>
          </div>
          <div class="flex shrink-0 items-center gap-2">
            <span class="tabular-nums text-[11px] font-semibold text-slate-700">{{ seg.percent }}٪</span>
            <span class="font-bold text-slate-900">
              <SharedMoneyDisplay :value="seg.value" />
            </span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>
