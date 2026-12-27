<script setup>
import { NAV_ITEMS } from '../../shared/constants/index.js'

const route = useRoute()
const mobileMenuOpen = ref(false)
const { displayCurrency, toggleCurrency } = useMoneyFormat()
const colorMode = useColorMode()

function toggleColorMode() {
  colorMode.preference = colorMode.value === 'dark' ? 'light' : 'dark'
}

const { data: health } = await useFetch('/api/health', {
  key: 'layout-health',
  lazy: true
})

const pageTitle = computed(() => {
  const exact = NAV_ITEMS.find((i) => i.to === route.path)
  if (exact) return exact.label
  const prefix = NAV_ITEMS.find((i) => i.to !== '/' && route.path.startsWith(i.to))
  return prefix?.label || 'مدیریت مالی ساختمان'
})

function isActive(to) {
  if (to === '/') return route.path === '/'
  return route.path === to || route.path.startsWith(`${to}/`)
}

watch(() => route.path, () => {
  mobileMenuOpen.value = false
})
</script>

<template>
  <div class="flex min-h-screen bg-slate-50 text-slate-900">
    <!-- Sidebar دسکتاپ -->
    <aside class="no-print hidden w-64 shrink-0 flex-col border-l border-slate-200 bg-white lg:flex">
      <div class="flex h-16 items-center gap-3 border-b border-slate-200 px-5">
        <div class="flex h-9 w-9 items-center justify-center rounded-xl bg-teal-700 text-white">
          <UIcon name="i-lucide-building-2" class="h-5 w-5" />
        </div>
        <div class="min-w-0">
          <div class="truncate text-sm font-bold text-slate-900">
            {{ health?.data?.buildingName || 'مدیریت مالی ساختمان' }}
          </div>
          <div class="text-[11px] text-slate-700">سامانه محلی و آفلاین</div>
        </div>
      </div>

      <nav class="flex-1 space-y-1 overflow-y-auto px-3 py-4">
        <NuxtLink
          v-for="item in NAV_ITEMS"
          :key="item.to"
          :to="item.to"
          class="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors"
          :class="isActive(item.to)
            ? 'bg-teal-50 text-teal-800'
            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'"
        >
          <UIcon :name="item.icon" class="h-4.5 w-4.5 shrink-0" />
          <span class="truncate">{{ item.label }}</span>
        </NuxtLink>
      </nav>

      <div class="border-t border-slate-200 p-3">
        <button
          type="button"
          class="flex w-full items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-xs text-slate-600 hover:bg-slate-50"
          @click="toggleCurrency"
        >
          <span>واحد نمایش مبلغ</span>
          <span class="font-semibold text-teal-700">
            {{ displayCurrency === 'TOMAN' ? 'تومان' : 'ریال' }}
          </span>
        </button>
      </div>
    </aside>

    <!-- Drawer موبایل -->
    <USlideover v-model:open="mobileMenuOpen" side="right" title="منوی سامانه">
      <template #body>
        <nav class="space-y-1">
          <NuxtLink
            v-for="item in NAV_ITEMS"
            :key="item.to"
            :to="item.to"
            class="flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium"
            :class="isActive(item.to)
              ? 'bg-teal-50 text-teal-800'
              : 'text-slate-600 hover:bg-slate-100'"
          >
            <UIcon :name="item.icon" class="h-4.5 w-4.5 shrink-0" />
            <span>{{ item.label }}</span>
          </NuxtLink>
        </nav>
      </template>
    </USlideover>

    <!-- بخش اصلی -->
    <div class="flex min-w-0 flex-1 flex-col">
      <header class="no-print sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-slate-200 bg-white/95 px-4 backdrop-blur lg:px-6">
        <div class="flex min-w-0 items-center gap-3">
          <UButton
            class="lg:hidden"
            icon="i-lucide-menu"
            color="neutral"
            variant="ghost"
            @click="mobileMenuOpen = true"
          />
          <div class="min-w-0">
            <h1 class="truncate text-base font-bold text-slate-900 lg:text-lg">{{ pageTitle }}</h1>
          </div>
        </div>

        <div class="flex items-center gap-2">
          <!-- میانبرهای سریع ثبت مالی -->
          <div class="hidden items-center gap-1.5 md:flex">
            <UButton to="/payments?action=new" size="xs" color="primary" icon="i-lucide-plus">
              ثبت واریزی
            </UButton>
            <UButton to="/expenses?action=new" size="xs" color="neutral" variant="outline" icon="i-lucide-minus">
              ثبت هزینه
            </UButton>
            <UButton to="/incomes?action=new" size="xs" color="neutral" variant="outline" icon="i-lucide-trending-up">
              ثبت درآمد
            </UButton>
          </div>

          <div class="hidden items-center gap-1.5 rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-600 sm:flex">
            <UIcon name="i-lucide-calendar" class="h-3.5 w-3.5" />
            <span class="tabular-nums">{{ health?.data?.todayJalali || '...' }}</span>
          </div>

          <ClientOnly>
            <UButton
              :icon="colorMode.value === 'dark' ? 'i-lucide-sun' : 'i-lucide-moon'"
              color="neutral"
              variant="outline"
              size="xs"
              :title="colorMode.value === 'dark' ? 'تغییر به حالت روشن' : 'تغییر به حالت تاریک'"
              @click="toggleColorMode"
            />
          </ClientOnly>

          <div
            class="flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium"
            :class="health?.data?.database?.connected
              ? 'bg-teal-50 text-teal-700'
              : 'bg-amber-50 text-amber-700'"
            :title="health?.data?.database?.message || ''"
          >
            <span
              class="h-2 w-2 rounded-full"
              :class="health?.data?.database?.connected ? 'bg-teal-500' : 'bg-amber-500'"
            />
            <span class="hidden sm:inline">
              {{ health?.data?.database?.connected ? 'دیتابیس متصل' : 'دیتابیس قطع' }}
            </span>
          </div>
        </div>
      </header>

      <main class="flex-1 p-4 lg:p-6">
        <slot />
      </main>
    </div>
  </div>
</template>
