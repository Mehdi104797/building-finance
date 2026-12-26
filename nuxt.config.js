// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-07-15',
  devtools: { enabled: false },

  modules: ['@nuxt/ui'],

  css: [
    '@fontsource/vazirmatn/400.css',
    '@fontsource/vazirmatn/500.css',
    '@fontsource/vazirmatn/600.css',
    '@fontsource/vazirmatn/700.css',
    '~/assets/css/main.css'
  ],

  // کاملاً آفلاین: غیرفعال‌سازی دریافت فونت از CDNهای خارجی و قفل کردن تم روشن
  ui: {
    fonts: false
  },

  colorMode: {
    preference: 'light',
    fallback: 'light'
  },

  // آیکون‌های Lucide فقط از پکیج محلی @iconify-json/lucide خوانده می‌شوند
  icon: {
    serverBundle: 'local',
    clientBundle: {
      scan: true
    }
  },

  app: {
    head: {
      htmlAttrs: {
        lang: 'fa',
        dir: 'rtl',
        class: 'light'
      },
      title: 'سامانه مدیریت مالی ساختمان',
      meta: [
        { charset: 'utf-8' },
        { name: 'viewport', content: 'width=device-width, initial-scale=1' },
        { name: 'description', content: 'سامانه محلی مدیریت مالی ساختمان مسکونی' }
      ]
    }
  },

  devServer: {
    host: '127.0.0.1',
    port: Number(process.env.PORT || 3000)
  },

  runtimeConfig: {
    storageDir: process.env.STORAGE_DIR || './storage',
    backupDir: process.env.BACKUP_DIR || './storage/backups',
    maxUploadMb: Number(process.env.MAX_UPLOAD_MB || 15),
    pgDumpPath: process.env.PG_DUMP_PATH || '',
    pgRestorePath: process.env.PG_RESTORE_PATH || '',
    psqlPath: process.env.PSQL_PATH || '',
    pdfBrowserChannel: process.env.PDF_BROWSER_CHANNEL || 'msedge',
    pdfBrowserExecutable: process.env.PDF_BROWSER_EXECUTABLE || '',
    backupCron: process.env.BACKUP_CRON || '',
    public: {
      appName: 'مدیریت مالی ساختمان',
      defaultDisplayCurrency: 'TOMAN'
    }
  },

  vite: {
    build: {
      target: 'es2022'
    }
  },

  nitro: {
    esbuild: {
      options: {
        target: 'es2022'
      }
    },
    experimental: {
      tasks: false
    }
  },

  typescript: {
    strict: false,
    typeCheck: false
  }
})
