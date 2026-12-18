<script setup lang="ts">
// Quick Look: a record's filled-in fields or a file, over everything, without opening a window.
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { Button, LoadingText } from 'frappe-ui'
import { useOS } from '@/desktop'
import { closeQuickLook, fileKind, looked } from '@/desktop/quick-look'
import { indicatorFor } from '@/indicators/indicator'
import { dtIcon } from '@/registry'
import StatusPill from './StatusPill.vue'
import { plainText } from '@/data/plain-text'
import { previewRows } from './quick-look-rows'

const TEXT_LIMIT = 200_000
const os = useOS()
const panel = ref<HTMLElement | null>(null)
const record = computed(() => (looked.value?.kind === 'record' ? looked.value.record : null))
const file = computed(() => (looked.value?.kind === 'file' ? looked.value.file : null))

const doc = computed(() => record.value && os.docFor(record.value.doctype, record.value.name))
const meta = computed(() => record.value && os.fieldMetaFor(record.value.doctype).data)
const rows = computed(() => (doc.value?.data && meta.value ? previewRows(doc.value.data, meta.value.fields, meta.value.title_field) : []))
const status = computed(() => (doc.value?.data ? indicatorFor(doc.value.data, meta.value?.indicator) : null))
const title = computed(() => {
  if (file.value) return file.value.file_name
  return plainText(doc.value?.data?.[meta.value?.title_field ?? '']) || record.value?.name || ''
})

const kind = computed(() => (file.value ? fileKind(file.value.file_name) : 'other'))
const text = ref('')
let cameFrom: HTMLElement | null = null
watch(looked, async (now, before) => {
  if (now && !before) {
    cameFrom = document.activeElement as HTMLElement | null
    window.addEventListener('keydown', onKey, { capture: true })
  }
  if (!now) {
    window.removeEventListener('keydown', onKey, { capture: true })
    cameFrom?.focus({ preventScroll: true }) // so the arrow keys go on from the same icon
    return
  }
  if (record.value) {
    void os.loadFieldMeta(record.value.doctype)
    void os.loadDoc(record.value.doctype, record.value.name)
  }
  text.value = ''
  if (file.value?.file_url && kind.value === 'text')
    text.value = await fetch(file.value.file_url).then((r) => (r.ok ? r.text() : "This file can't be read."), () => "This file can't be read.")
  await nextTick()
  panel.value?.focus()
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, { capture: true }))

// Every key is kept from what is underneath: Space would look again, and Delete would remove.
function onKey(e: KeyboardEvent) {
  if (e.key === 'Tab') return
  e.stopPropagation()
  if (e.key === 'Enter') open()
  else if (e.key !== 'Escape' && e.key !== ' ') return
  e.preventDefault()
  closeQuickLook()
}
function open() {
  if (record.value) os.openRecordGlobal(record.value.doctype, record.value.name)
  else if (file.value) os.openRecordGlobal('File', file.value.name)
  closeQuickLook()
}
</script>

<template>
  <div v-if="looked" class="fixed inset-0 z-[94500] grid place-items-center" @pointerdown.self="closeQuickLook()">
    <section ref="panel" role="dialog" :aria-label="`Quick Look: ${title}`" tabindex="-1"
      class="quick-look flex max-h-[78vh] w-[640px] max-w-[92vw] flex-col overflow-hidden rounded-6 border border-outline-elevation-2 bg-surface-elevation-2 shadow-2xl outline-none">
      <header class="flex items-center gap-2.5 border-b border-outline-gray-1 py-2 pl-4 pr-2">
        <span :class="record ? dtIcon(record.doctype) : 'lucide-file'" class="size-4 flex-shrink-0 text-ink-gray-6" aria-hidden="true"></span>
        <h2 class="min-w-0 flex-1 truncate text-base-medium text-ink-gray-9">{{ title }}</h2>
        <StatusPill v-if="status" :value="status.label" :theme="status.color" />
        <Button v-if="file?.file_url" variant="ghost" icon="lucide-download" aria-label="Download" :link="file.file_url" />
        <Button label="Open" @click="open" />
        <Button variant="ghost" icon="lucide-x" aria-label="Close" @click="closeQuickLook()" />
      </header>

      <div v-if="record" class="overflow-y-auto px-4 py-2">
        <p v-if="doc?.error" class="py-6 text-center text-p-sm text-ink-red-6">{{ doc.error }}</p>
        <LoadingText v-else-if="!doc?.data || !meta" class="py-4" :lines="5" />
        <dl v-else class="divide-y divide-outline-gray-1">
          <div v-for="row in rows" :key="row.label" class="grid grid-cols-[160px_1fr] gap-4 py-2.5">
            <dt class="text-p-sm text-ink-gray-5">{{ row.label }}</dt>
            <dd class="line-clamp-6 whitespace-pre-line break-words text-p-sm text-ink-gray-8">{{ row.value }}</dd>
          </div>
        </dl>
        <p v-if="doc?.data && meta && !rows.length" class="py-6 text-center text-sm text-ink-gray-5">Nothing is filled in yet.</p>
      </div>

      <div v-else-if="file" class="grid min-h-[200px] place-items-center overflow-auto bg-surface-gray-1">
        <p v-if="!file.file_url || kind === 'other'" class="py-10 text-sm text-ink-gray-5">There is no preview for this kind of file.</p>
        <img v-else-if="kind === 'image'" :src="file.file_url" :alt="file.file_name" class="max-h-[68vh] max-w-full object-contain" />
        <iframe v-else-if="kind === 'pdf'" :src="file.file_url" :title="file.file_name" class="h-[68vh] w-full"></iframe>
        <video v-else-if="kind === 'video'" :src="file.file_url" controls class="max-h-[68vh] max-w-full"></video>
        <audio v-else-if="kind === 'audio'" :src="file.file_url" controls class="my-10"></audio>
        <pre v-else class="h-full w-full whitespace-pre-wrap break-words p-4 text-p-sm text-ink-gray-8">{{ text.slice(0, TEXT_LIMIT) }}</pre>
      </div>
    </section>
  </div>
</template>

<style scoped>
.quick-look {
  animation: look-in 0.14s cubic-bezier(0.2, 0.8, 0.2, 1);
}
@keyframes look-in {
  from {
    opacity: 0;
    transform: scale(0.96);
  }
}
@media (prefers-reduced-motion: reduce) {
  .quick-look {
    animation: none;
  }
}
</style>
