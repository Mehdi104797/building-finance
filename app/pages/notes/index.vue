<script setup>
import {
  NOTE_KIND_LABELS,
  NOTE_PRIORITY_LABELS,
  NOTE_STATUS_LABELS,
  CONTACT_GROUP_LABELS
} from '#shared/constants/index.js'
import { formatJalali, toJalaliParts } from '#shared/utils/jalali.js'

const api = useApi()
const activeTab = ref('notes') // notes | duties | contacts
const errorMsg = ref('')
const copyNotice = ref('')

// فیلترها
const noteKindFilter = ref('ALL')
const noteSearch = ref('')
const dutyStatusFilter = ref('ALL')
const contactGroupFilter = ref('ALL')
const contactSearch = ref('')

const { data: notesRes, refresh: refreshNotes, pending: notesPending } = await useFetch('/api/notes', {
  query: computed(() => ({
    excludeKind: 'DUTY',
    kind: noteKindFilter.value !== 'ALL' ? noteKindFilter.value : undefined,
    search: noteSearch.value || undefined
  }))
})

const { data: dutiesRes, refresh: refreshDuties, pending: dutiesPending } = await useFetch('/api/notes', {
  query: computed(() => ({
    kind: 'DUTY',
    status: dutyStatusFilter.value !== 'ALL' ? dutyStatusFilter.value : undefined
  }))
})

const { data: contactsRes, refresh: refreshContacts, pending: contactsPending } = await useFetch('/api/contacts', {
  query: computed(() => ({
    roleGroup: contactGroupFilter.value !== 'ALL' ? contactGroupFilter.value : undefined,
    search: contactSearch.value || undefined
  }))
})

const notes = computed(() => notesRes.value?.data || [])
const duties = computed(() => dutiesRes.value?.data || [])
const contacts = computed(() => contactsRes.value?.data || [])

// گزینه‌های Select (بدون رشته خالی)
const nonDutyKindItems = [
  { label: 'یادداشت عمومی', value: 'NOTE' },
  { label: 'برنامه مالی', value: 'FINANCIAL_PLAN' },
  { label: 'برنامه آینده ساختمان', value: 'BUILDING_PLAN' },
  { label: 'مشکل احتمالی آینده', value: 'FUTURE_ISSUE' }
]
const priorityItems = Object.entries(NOTE_PRIORITY_LABELS).map(([value, label]) => ({ value, label }))
const statusItems = Object.entries(NOTE_STATUS_LABELS).map(([value, label]) => ({ value, label }))
const contactGroupItems = Object.entries(CONTACT_GROUP_LABELS).map(([value, label]) => ({ value, label }))

function priorityColor(p) {
  if (p === 'URGENT') return 'error'
  if (p === 'HIGH') return 'warning'
  return 'neutral'
}

// ==========================================
// مودال یادداشت / برنامه / مشکل / وظیفه
// ==========================================
const noteModal = ref(false)
const editingNoteId = ref(null)
const savingNote = ref(false)
const newChecklistText = ref('')
const checklistDraft = ref([])

const noteForm = reactive({
  kind: 'NOTE',
  title: '',
  body: '',
  priority: 'NORMAL',
  status: 'PENDING',
  assigneeName: '',
  dueDate: '',
  estimatedCost: '',
  isPinned: false
})

function openCreateNote(kind = 'NOTE') {
  editingNoteId.value = null
  Object.assign(noteForm, {
    kind,
    title: '',
    body: '',
    priority: 'NORMAL',
    status: 'PENDING',
    assigneeName: '',
    dueDate: '',
    estimatedCost: '',
    isPinned: false
  })
  checklistDraft.value = []
  newChecklistText.value = ''
  errorMsg.value = ''
  noteModal.value = true
}

function openEditNote(note) {
  editingNoteId.value = note.id
  const j = note.dueDate ? toJalaliParts(note.dueDate) : null
  const dueStr = j ? `${j.jy}/${String(j.jm).padStart(2, '0')}/${String(j.jd).padStart(2, '0')}` : ''
  Object.assign(noteForm, {
    kind: note.kind,
    title: note.title,
    body: note.body || '',
    priority: note.priority,
    status: note.status,
    assigneeName: note.assigneeName || '',
    dueDate: dueStr,
    estimatedCost: note.estimatedCost ? String(note.estimatedCost) : '',
    isPinned: Boolean(note.isPinned)
  })
  checklistDraft.value = []
  newChecklistText.value = ''
  errorMsg.value = ''
  noteModal.value = true
}

function addDraftChecklist() {
  const txt = newChecklistText.value.trim()
  if (!txt) return
  checklistDraft.value.push(txt)
  newChecklistText.value = ''
}

async function saveNote() {
  savingNote.value = true
  errorMsg.value = ''
  try {
    const payload = {
      kind: noteForm.kind,
      title: noteForm.title,
      body: noteForm.body || null,
      priority: noteForm.priority,
      status: noteForm.status,
      assigneeName: noteForm.assigneeName || null,
      dueDate: noteForm.dueDate || null,
      estimatedCost: noteForm.estimatedCost || null,
      isPinned: noteForm.isPinned
    }
    if (editingNoteId.value) {
      await api.put(`/api/notes/${editingNoteId.value}`, payload)
    } else {
      await api.post('/api/notes', {
        ...payload,
        checklistItems: checklistDraft.value
      })
    }
    noteModal.value = false
    await Promise.all([refreshNotes(), refreshDuties()])
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    savingNote.value = false
  }
}

async function togglePin(note) {
  await api.put(`/api/notes/${note.id}`, { isPinned: !note.isPinned })
  await Promise.all([refreshNotes(), refreshDuties()])
}

async function updateNoteStatus(note, status) {
  await api.put(`/api/notes/${note.id}`, { status })
  await Promise.all([refreshNotes(), refreshDuties()])
}

async function deleteNote(note) {
  await api.del(`/api/notes/${note.id}`)
  await Promise.all([refreshNotes(), refreshDuties()])
}

// چک‌لیست تعاملی داخل کارت یادداشت
const inlineItemInputs = reactive({})

async function addInlineChecklist(noteId) {
  const text = (inlineItemInputs[noteId] || '').trim()
  if (!text) return
  await api.post(`/api/notes/${noteId}/checklist`, { text })
  inlineItemInputs[noteId] = ''
  await Promise.all([refreshNotes(), refreshDuties()])
}

async function toggleChecklistItem(item) {
  await api.patch(`/api/notes/checklist/${item.id}`, { isDone: !item.isDone })
  await Promise.all([refreshNotes(), refreshDuties()])
}

async function deleteChecklistItem(item) {
  await api.del(`/api/notes/checklist/${item.id}`)
  await Promise.all([refreshNotes(), refreshDuties()])
}

// ==========================================
// مودال شماره‌های مهم ساختمان
// ==========================================
const contactModal = ref(false)
const editingContactId = ref(null)
const savingContact = ref(false)
const contactForm = reactive({
  fullName: '',
  roleGroup: 'GUARD',
  roleTitle: '',
  phone: '',
  secondaryPhone: '',
  description: '',
  isPinned: false
})

function openCreateContact() {
  editingContactId.value = null
  Object.assign(contactForm, {
    fullName: '',
    roleGroup: 'GUARD',
    roleTitle: '',
    phone: '',
    secondaryPhone: '',
    description: '',
    isPinned: false
  })
  errorMsg.value = ''
  contactModal.value = true
}

function openEditContact(c) {
  editingContactId.value = c.id
  Object.assign(contactForm, {
    fullName: c.fullName,
    roleGroup: c.roleGroup,
    roleTitle: c.roleTitle || '',
    phone: c.phone,
    secondaryPhone: c.secondaryPhone || '',
    description: c.description || '',
    isPinned: Boolean(c.isPinned)
  })
  errorMsg.value = ''
  contactModal.value = true
}

async function saveContact() {
  savingContact.value = true
  errorMsg.value = ''
  try {
    const payload = {
      ...contactForm,
      roleTitle: contactForm.roleTitle || null,
      secondaryPhone: contactForm.secondaryPhone || null,
      description: contactForm.description || null
    }
    if (editingContactId.value) {
      await api.put(`/api/contacts/${editingContactId.value}`, payload)
    } else {
      await api.post('/api/contacts', payload)
    }
    contactModal.value = false
    await refreshContacts()
  } catch (err) {
    errorMsg.value = err.message
  } finally {
    savingContact.value = false
  }
}

async function deleteContact(c) {
  await api.del(`/api/contacts/${c.id}`)
  await refreshContacts()
}

async function copyPhone(phone) {
  try {
    await navigator.clipboard.writeText(phone)
    copyNotice.value = `شماره ${phone} کپی شد.`
    setTimeout(() => { copyNotice.value = '' }, 2000)
  } catch {
    copyNotice.value = phone
  }
}
</script>

<template>
  <div class="space-y-5">
    <SharedPageHeader
      title="دفترچه مدیریت"
      description="یادداشت‌ها و چک‌لیست‌ها، برنامه‌های مالی و آینده ساختمان، مشکلات احتمالی، وظایف افراد و شماره‌های مهم"
    >
      <template #actions>
        <UButton
          v-if="activeTab === 'contacts'"
          color="primary"
          icon="i-lucide-phone-call"
          @click="openCreateContact"
        >
          افزودن شماره جدید
        </UButton>
        <UButton
          v-else-if="activeTab === 'duties'"
          color="primary"
          icon="i-lucide-plus"
          @click="openCreateNote('DUTY')"
        >
          ثبت وظیفه جدید
        </UButton>
        <UButton
          v-else
          color="primary"
          icon="i-lucide-plus"
          @click="openCreateNote('NOTE')"
        >
          یادداشت / برنامه جدید
        </UButton>
      </template>
    </SharedPageHeader>

    <UAlert v-if="copyNotice" color="success" variant="subtle" :title="copyNotice" />

    <!-- تب‌های اصلی -->
    <div class="flex flex-wrap gap-2">
      <UButton
        :color="activeTab === 'notes' ? 'primary' : 'neutral'"
        :variant="activeTab === 'notes' ? 'solid' : 'outline'"
        size="sm"
        icon="i-lucide-list-checks"
        @click="activeTab = 'notes'"
      >
        یادداشت‌ها و چک‌لیست ({{ notes.length }})
      </UButton>
      <UButton
        :color="activeTab === 'duties' ? 'primary' : 'neutral'"
        :variant="activeTab === 'duties' ? 'solid' : 'outline'"
        size="sm"
        icon="i-lucide-clipboard-check"
        @click="activeTab = 'duties'"
      >
        وظایف افراد ({{ duties.length }})
      </UButton>
      <UButton
        :color="activeTab === 'contacts' ? 'primary' : 'neutral'"
        :variant="activeTab === 'contacts' ? 'solid' : 'outline'"
        size="sm"
        icon="i-lucide-contact"
        @click="activeTab = 'contacts'"
      >
        شماره‌های مهم ({{ contacts.length }})
      </UButton>
    </div>

    <!-- تب ۱: یادداشت‌ها و چک‌لیست -->
    <div v-if="activeTab === 'notes'" class="space-y-4">
      <div class="flex flex-wrap items-center gap-2">
        <UInput v-model="noteSearch" icon="i-lucide-search" placeholder="جست‌وجو..." class="w-56" size="sm" />
        <UButton
          v-for="opt in [{ label: 'همه', value: 'ALL' }, ...nonDutyKindItems]"
          :key="opt.value"
          size="xs"
          :color="noteKindFilter === opt.value ? 'primary' : 'neutral'"
          :variant="noteKindFilter === opt.value ? 'solid' : 'outline'"
          @click="noteKindFilter = opt.value"
        >
          {{ opt.label }}
        </UButton>
      </div>

      <SharedEmptyState
        v-if="!notesPending && notes.length === 0"
        icon="i-lucide-notebook-pen"
        title="هنوز یادداشت یا برنامه‌ای ثبت نشده است"
        description="برنامه‌های مالی، برنامه‌های آینده ساختمان، مشکلات احتمالی و چک‌لیست‌های مهم خودتان را اینجا ثبت کنید."
      />

      <div v-else class="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <div
          v-for="note in notes"
          :key="note.id"
          class="flex flex-col justify-between rounded-2xl border bg-white p-5"
          :class="note.isPinned ? 'border-teal-300 ring-1 ring-teal-100' : 'border-slate-200'"
        >
          <div class="space-y-3">
            <div class="flex items-start justify-between gap-2">
              <div class="space-y-1">
                <div class="flex flex-wrap items-center gap-1.5">
                  <UBadge size="xs" color="primary" variant="subtle">{{ NOTE_KIND_LABELS[note.kind] }}</UBadge>
                  <UBadge size="xs" :color="priorityColor(note.priority)" variant="subtle">{{ NOTE_PRIORITY_LABELS[note.priority] }}</UBadge>
                  <UBadge v-if="note.status === 'DONE'" size="xs" color="success" variant="subtle">انجام‌شده</UBadge>
                </div>
                <h3 class="text-sm font-bold text-slate-900" :class="note.status === 'DONE' ? 'line-through opacity-60' : ''">
                  {{ note.title }}
                </h3>
              </div>
              <div class="flex items-center gap-1">
                <UButton
                  size="xs"
                  :color="note.isPinned ? 'primary' : 'neutral'"
                  variant="ghost"
                  icon="i-lucide-pin"
                  title="پین کردن در بالا"
                  @click="togglePin(note)"
                />
                <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-pencil" @click="openEditNote(note)" />
                <UButton size="xs" color="error" variant="ghost" icon="i-lucide-trash-2" @click="deleteNote(note)" />
              </div>
            </div>

            <p v-if="note.body" class="whitespace-pre-line text-xs leading-6 text-slate-600">{{ note.body }}</p>

            <div v-if="note.dueDate || note.estimatedCost" class="flex flex-wrap gap-3 text-[11px] text-slate-700">
              <span v-if="note.dueDate">موعد: {{ formatJalali(note.dueDate) }}</span>
              <span v-if="note.estimatedCost">برآورد هزینه: <SharedMoneyDisplay :value="note.estimatedCost" /></span>
            </div>

            <!-- چک‌لیست تعاملی -->
            <div class="space-y-1.5 border-t border-slate-100 pt-3">
              <div
                v-for="item in note.checklist"
                :key="item.id"
                class="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2.5 py-1.5 text-xs"
              >
                <button
                  type="button"
                  class="flex flex-1 items-center gap-2 text-right"
                  @click="toggleChecklistItem(item)"
                >
                  <UIcon
                    :name="item.isDone ? 'i-lucide-check-square' : 'i-lucide-square'"
                    class="h-4 w-4 shrink-0"
                    :class="item.isDone ? 'text-teal-600' : 'text-slate-600'"
                  />
                  <span :class="item.isDone ? 'line-through text-slate-600' : 'text-slate-800'">{{ item.text }}</span>
                </button>
                <UButton size="xs" color="error" variant="ghost" icon="i-lucide-x" @click="deleteChecklistItem(item)" />
              </div>

              <div class="flex items-center gap-1.5 pt-1">
                <UInput
                  v-model="inlineItemInputs[note.id]"
                  size="xs"
                  placeholder="افزودن آیتم چک‌لیست..."
                  class="flex-1"
                  @keyup.enter="addInlineChecklist(note.id)"
                />
                <UButton size="xs" color="neutral" variant="outline" icon="i-lucide-plus" @click="addInlineChecklist(note.id)" />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- تب ۲: وظایف افراد -->
    <div v-else-if="activeTab === 'duties'" class="space-y-4">
      <div class="flex items-center gap-3">
        <USelect v-model="dutyStatusFilter" :items="[{ label: 'همه وضعیت‌ها', value: 'ALL' }, ...statusItems]" class="w-48" size="sm" />
      </div>

      <SharedEmptyState
        v-if="!dutiesPending && duties.length === 0"
        icon="i-lucide-clipboard-check"
        title="وظیفه‌ای ثبت نشده است"
        description="کارها و مسئولیت‌های سرایدار، مدیر، اعضای هیئت‌مدیره یا پیمانکاران را اینجا پیگیری کنید."
      />

      <div v-else class="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
        <table class="w-full text-right text-sm">
          <thead>
            <tr class="border-b border-slate-200 bg-slate-50 text-xs text-slate-600">
              <th class="px-4 py-3">عنوان وظیفه</th>
              <th class="px-4 py-3">مسئول انجام</th>
              <th class="px-4 py-3">اولویت</th>
              <th class="px-4 py-3">مهلت</th>
              <th class="px-4 py-3">وضعیت</th>
              <th class="px-4 py-3">عملیات</th>
            </tr>
          </thead>
          <tbody class="divide-y divide-slate-100">
            <tr v-for="d in duties" :key="d.id" class="hover:bg-slate-50">
              <td class="px-4 py-3">
                <div class="font-semibold text-slate-900" :class="d.status === 'DONE' ? 'line-through opacity-60' : ''">{{ d.title }}</div>
                <div v-if="d.body" class="text-xs text-slate-700">{{ d.body }}</div>
              </td>
              <td class="px-4 py-3 text-xs font-medium text-teal-800">{{ d.assigneeName || 'تعیین‌نشده' }}</td>
              <td class="px-4 py-3">
                <UBadge size="xs" :color="priorityColor(d.priority)" variant="subtle">{{ NOTE_PRIORITY_LABELS[d.priority] }}</UBadge>
              </td>
              <td class="px-4 py-3 text-xs tabular-nums">{{ d.dueDate ? formatJalali(d.dueDate) : '—' }}</td>
              <td class="px-4 py-3 w-40">
                <USelect
                  :model-value="d.status"
                  :items="statusItems"
                  size="xs"
                  @update:model-value="(val) => updateNoteStatus(d, val)"
                />
              </td>
              <td class="px-4 py-3">
                <div class="flex items-center gap-1">
                  <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-pencil" @click="openEditNote(d)" />
                  <UButton size="xs" color="error" variant="ghost" icon="i-lucide-trash-2" @click="deleteNote(d)" />
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <!-- تب ۳: شماره‌های مهم ساختمان -->
    <div v-else class="space-y-4">
      <div class="flex flex-wrap items-center gap-3">
        <UInput v-model="contactSearch" icon="i-lucide-search" placeholder="جست‌وجوی نام، سمت یا شماره..." class="w-64" size="sm" />
        <USelect v-model="contactGroupFilter" :items="[{ label: 'همه گروه‌ها', value: 'ALL' }, ...contactGroupItems]" class="w-48" size="sm" />
      </div>

      <SharedEmptyState
        v-if="!contactsPending && contacts.length === 0"
        icon="i-lucide-contact"
        title="شماره‌ای ثبت نشده است"
        description="شماره نگهبان، سرایدار، اعضای هیئت‌مدیره، سرویس‌کار آسانسور و شماره‌های اضطراری را اینجا ذخیره کنید."
      />

      <div v-else class="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <div
          v-for="c in contacts"
          :key="c.id"
          class="rounded-2xl border bg-white p-4"
          :class="c.isPinned ? 'border-teal-300' : 'border-slate-200'"
        >
          <div class="flex items-start justify-between gap-2">
            <div>
              <UBadge size="xs" color="neutral" variant="subtle">{{ CONTACT_GROUP_LABELS[c.roleGroup] }}</UBadge>
              <h3 class="mt-1.5 font-bold text-slate-900">{{ c.fullName }}</h3>
              <p v-if="c.roleTitle" class="text-xs text-slate-700">{{ c.roleTitle }}</p>
            </div>
            <div class="flex items-center gap-1">
              <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-pencil" @click="openEditContact(c)" />
              <UButton size="xs" color="error" variant="ghost" icon="i-lucide-trash-2" @click="deleteContact(c)" />
            </div>
          </div>

          <div class="mt-3 space-y-1.5">
            <div class="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2 text-xs">
              <span class="font-mono font-bold text-teal-800" dir="ltr">{{ c.phone }}</span>
              <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-copy" @click="copyPhone(c.phone)" />
            </div>
            <div v-if="c.secondaryPhone" class="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-1.5 text-xs">
              <span class="font-mono text-slate-700" dir="ltr">{{ c.secondaryPhone }}</span>
              <UButton size="xs" color="neutral" variant="ghost" icon="i-lucide-copy" @click="copyPhone(c.secondaryPhone)" />
            </div>
          </div>
          <p v-if="c.description" class="mt-2 text-xs text-slate-700">{{ c.description }}</p>
        </div>
      </div>
    </div>

    <!-- مودال یادداشت / وظیفه -->
    <UModal v-model:open="noteModal" :title="editingNoteId ? 'ویرایش مورد' : (noteForm.kind === 'DUTY' ? 'ثبت وظیفه جدید' : 'ثبت یادداشت / برنامه جدید')">
      <template #body>
        <div class="space-y-3">
          <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
          <div class="grid grid-cols-2 gap-3">
            <UFormField label="نوع">
              <USelect v-model="noteForm.kind" :items="[...nonDutyKindItems, { label: 'وظیفه فرد', value: 'DUTY' }]" class="w-full" />
            </UFormField>
            <UFormField label="اولویت">
              <USelect v-model="noteForm.priority" :items="priorityItems" class="w-full" />
            </UFormField>
          </div>
          <UFormField label="عنوان" required>
            <UInput v-model="noteForm.title" class="w-full" />
          </UFormField>
          <UFormField label="توضیحات">
            <UTextarea v-model="noteForm.body" :rows="3" class="w-full" />
          </UFormField>
          <div class="grid grid-cols-2 gap-3">
            <UFormField label="مسئول انجام (اختیاری)">
              <UInput v-model="noteForm.assigneeName" placeholder="مثلاً سرایدار، آقای ..." class="w-full" />
            </UFormField>
            <UFormField label="وضعیت">
              <USelect v-model="noteForm.status" :items="statusItems" class="w-full" />
            </UFormField>
          </div>
          <UFormField label="تاریخ موعد (اختیاری)">
            <SharedJalaliDateInput v-model="noteForm.dueDate" />
          </UFormField>
          <UFormField label="برآورد هزینه (اختیاری)">
            <SharedMoneyInput v-model="noteForm.estimatedCost" />
          </UFormField>
          <UCheckbox v-model="noteForm.isPinned" label="پین شود (نمایش در بالا و داشبورد)" />

          <div v-if="!editingNoteId" class="space-y-2 border-t border-slate-100 pt-3">
            <div class="text-xs font-semibold text-slate-700">آیتم‌های اولیه چک‌لیست (اختیاری)</div>
            <div class="flex gap-2">
              <UInput v-model="newChecklistText" size="xs" placeholder="مثلاً گرفتن پیش‌فاکتور از تعمیرکار..." class="flex-1" @keyup.enter="addDraftChecklist" />
              <UButton size="xs" color="neutral" variant="outline" @click="addDraftChecklist">افزودن</UButton>
            </div>
            <ul class="space-y-1 text-xs text-slate-700">
              <li v-for="(txt, idx) in checklistDraft" :key="idx" class="flex items-center justify-between rounded bg-slate-50 px-2 py-1">
                <span>• {{ txt }}</span>
                <UButton size="xs" color="error" variant="ghost" icon="i-lucide-x" @click="checklistDraft.splice(idx, 1)" />
              </li>
            </ul>
          </div>
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="noteModal = false">انصراف</UButton>
          <UButton color="primary" :loading="savingNote" @click="saveNote">ذخیره</UButton>
        </div>
      </template>
    </UModal>

    <!-- مودال شماره مهم -->
    <UModal v-model:open="contactModal" :title="editingContactId ? 'ویرایش شماره تماس' : 'افزودن شماره مهم ساختمان'">
      <template #body>
        <div class="space-y-3">
          <UAlert v-if="errorMsg" color="error" :title="errorMsg" />
          <div class="grid grid-cols-2 gap-3">
            <UFormField label="نام و نام خانوادگی" required><UInput v-model="contactForm.fullName" class="w-full" /></UFormField>
            <UFormField label="گروه"><USelect v-model="contactForm.roleGroup" :items="contactGroupItems" class="w-full" /></UFormField>
          </div>
          <UFormField label="سمت / عنوان"><UInput v-model="contactForm.roleTitle" placeholder="مثلاً رئیس هیئت‌مدیره، نگهبان شب" class="w-full" /></UFormField>
          <div class="grid grid-cols-2 gap-3">
            <UFormField label="شماره تماس اصلی" required><UInput v-model="contactForm.phone" dir="ltr" class="w-full" /></UFormField>
            <UFormField label="شماره دوم"><UInput v-model="contactForm.secondaryPhone" dir="ltr" class="w-full" /></UFormField>
          </div>
          <UFormField label="توضیحات (مثلاً ساعت پاسخ‌گویی)"><UTextarea v-model="contactForm.description" :rows="2" class="w-full" /></UFormField>
          <UCheckbox v-model="contactForm.isPinned" label="نمایش در بالای لیست شماره‌ها" />
        </div>
      </template>
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <UButton color="neutral" variant="outline" @click="contactModal = false">انصراف</UButton>
          <UButton color="primary" :loading="savingContact" @click="saveContact">ذخیره</UButton>
        </div>
      </template>
    </UModal>
  </div>
</template>
