<script setup>
const props = defineProps({
  bars: { type: Array, default: () => [] }, // [{ label, value, color? }]
  emptyText: { type: String, default: 'داده‌ای برای نمایش وجود ندارد' },
  maxValue: { type: [String, Number], default: null }
})

const effectiveMax = computed(() => {
  if (props.maxValue && Number(props.maxValue) > 0) return Number(props.maxValue)
  let m = 0
  for (const b of props.bars) {
    const n = Number(BigInt(b.value || 0))
    if (n > m) m = n
  }
  return m
})

function barHeightPct(val) {
  const max = effectiveMax.value
  const n = Number(BigInt(val || 0))
  if (!max || n <= 0) return 0
  return Math.max(4, Math.round((n / max) * 100))
}
</script>

<template>
  <div>
    <SharedEmptyState v-if="effectiveMax <= 0" icon="i-lucide-bar-chart-3" :title="emptyText" />
    <div v-else class="flex h-52 items-end justify-around gap-4 border-b border-slate-200 px-3 pt-4 pb-2">
      <div
        v-for="(b, idx) in bars"
        :key="idx"
        class="flex h-full flex-1 flex-col items-center justify-end gap-1.5"
      >
        <div class="text-center text-[11px] font-bold text-slate-800">
          <SharedMoneyDisplay :value="b.value" />
        </div>
        <div class="flex h-full w-full max-w-20 items-end justify-center">
          <div
            class="w-full rounded-t-xl transition-all duration-300"
            :style="{
              height: `${barHeightPct(b.value)}%`,
              backgroundColor: b.color || '#0f766e'
            }"
          />
        </div>
        <div class="mt-1 text-center text-xs font-medium text-slate-700">
          {{ b.label }}
        </div>
      </div>
    </div>
  </div>
</template>
