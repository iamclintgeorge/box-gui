<script setup lang="ts">
// The Finder's Files location: the site's files in their folders, with upload, new folder and delete.
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { Button, dialog, toast } from 'frappe-ui'
import { Marquee } from '@/desktop/marquee'
import { fileKind, quickLookFile, type FileKind } from '@/desktop/quick-look'
import MarqueeBox from '@/components/MarqueeBox.vue'
import OSContextMenu, { type ContextMenuOption } from '@/components/OSContextMenu.vue'
import { addFiles, addFolder, files, loadMoreFiles, openFolder, removeFiles, searchFiles, stepsOf, type SiteFile } from './files'
import { clearFinderQuery, finderQuery } from './search'
import { clearFinderSelection, isFinderTileSelected, selectFinderTile, selectedFinderTiles, setFinderSelection } from './selection'
import { onTileKeys } from './tile-keys'

const SEARCH_AFTER_MS = 250
const body = ref<HTMLElement | null>(null)
const picker = ref<HTMLInputElement | null>(null)
const busy = ref(false)
const isOver = ref(false)
const steps = computed(() => stepsOf(files.folder))
const selected = computed(() => files.items.filter((item) => isFinderTileSelected(item.name)))

void openFolder(files.folder)
let timer = 0
watch(finderQuery, (query) => {
  clearTimeout(timer)
  timer = window.setTimeout(() => (query.trim() ? searchFiles(query.trim()) : openFolder(files.folder)), SEARCH_AFTER_MS)
})

const marquee = new Marquee({ area: () => body.value, itemAttribute: 'data-finder-tile', selected: selectedFinderTiles, select: setFinderSelection, scrolls: true })
const marqueeBox = marquee.box
onBeforeUnmount(() => { marquee.stop(); clearTimeout(timer) })
function onBodyDown(e: PointerEvent) {
  if (!(e.target as HTMLElement).closest('[data-finder-tile],button')) marquee.begin(e)
}

function goTo(folder: string) {
  clearFinderSelection()
  clearFinderQuery()
  void openFolder(folder)
}
const open = (item: SiteFile) => (item.is_folder ? goTo(item.name) : quickLookFile(item))
const onKey = (e: KeyboardEvent) => body.value && onTileKeys(e, body.value, {
  open: () => { if (selected.value[0]) open(selected.value[0]) },
  look: () => { const file = selected.value.find((item) => !item.is_folder); if (file) quickLookFile(file) },
  remove: () => askToDelete(selected.value),
})

async function work(task: () => Promise<unknown>, done: string) {
  busy.value = true
  try {
    await task()
    toast.success(done)
  } catch (e) {
    toast.error((e as Error).message)
  } finally {
    busy.value = false
  }
}
function upload(list: FileList | null | undefined) {
  const chosen = [...(list ?? [])]
  if (chosen.length) void work(() => addFiles(chosen), chosen.length === 1 ? `Uploaded ${chosen[0].name}` : `Uploaded ${chosen.length} files`)
}
function onPicked(e: Event) {
  const input = e.target as HTMLInputElement
  upload(input.files)
  input.value = '' // so the same file can be chosen again
}
function newFolder() {
  dialog.prompt({
    title: 'New folder',
    fields: [{ name: 'name', label: 'Name', required: true }],
    confirmLabel: 'Create',
    onConfirm: ({ values }: { values: { name: string } }) => addFolder(values.name.trim()),
  })
}
function askToDelete(items: SiteFile[]) {
  if (!items.length) return
  const what = items.length === 1 ? items[0].file_name : `${items.length} items`
  dialog.confirm({
    title: `Delete ${what}?`, message: "This can't be undone.", theme: 'red', confirmLabel: 'Delete',
    onConfirm: async () => { await removeFiles(items); clearFinderSelection() },
  })
}

function menuFor(item: SiteFile): ContextMenuOption[] {
  const group = isFinderTileSelected(item.name) && selected.value.length > 1 ? selected.value : [item]
  const remove = { label: group.length > 1 ? `Delete ${group.length} Items` : 'Delete', icon: 'lucide-trash-2', theme: 'red' as const, onClick: () => askToDelete(group) }
  if (group.length > 1) return [remove]
  return [{ label: item.is_folder ? 'Open' : 'Quick Look', icon: item.is_folder ? 'lucide-folder-open' : 'lucide-eye', onClick: () => open(item) }, { separator: true }, remove]
}
const onTileMenu = (item: SiteFile) => { if (!isFinderTileSelected(item.name)) selectFinderTile(item.name) }

const ICONS: Record<FileKind, string> = { image: 'lucide-image', pdf: 'lucide-file-text', video: 'lucide-film', audio: 'lucide-music', text: 'lucide-file-text', other: 'lucide-file' }
const iconOf = (item: SiteFile) => (item.is_folder ? 'lucide-folder' : ICONS[fileKind(item.file_name)])
const isPicture = (item: SiteFile) => !item.is_folder && !!item.file_url && fileKind(item.file_name) === 'image'
</script>

<template>
  <div class="flex min-w-0 flex-1 flex-col">
    <div class="flex h-11 flex-shrink-0 items-center gap-1 border-b border-outline-gray-1 pl-4 pr-3">
      <nav aria-label="Folder" class="flex min-w-0 flex-1 items-center gap-0.5 text-sm">
        <template v-for="(step, i) in steps" :key="step.folder">
          <span v-if="i" class="lucide-chevron-right size-3.5 flex-shrink-0 text-ink-gray-4" aria-hidden="true"></span>
          <button type="button" class="cursor-pointer truncate rounded-2 px-1.5 py-1 hover:bg-surface-gray-2" :class="i === steps.length - 1 ? 'text-ink-gray-9' : 'text-ink-gray-5'" @click="goTo(step.folder)">{{ step.label }}</button>
        </template>
      </nav>
      <Button variant="ghost" icon-left="lucide-folder-plus" label="New folder" @click="newFolder" />
      <Button icon-left="lucide-upload" label="Upload" :loading="busy" @click="picker?.click()" />
      <input ref="picker" type="file" multiple class="hidden" aria-hidden="true" tabindex="-1" @change="onPicked" />
    </div>

    <div
      ref="body"
      tabindex="-1"
      class="relative min-h-0 flex-1 overflow-auto px-[22px] py-5 outline-none"
      :class="{ 'bg-surface-gray-2': isOver }"
      @pointerdown="onBodyDown" @keydown="onKey"
      @dragover.prevent="isOver = true" @dragleave.self="isOver = false" @drop.prevent="isOver = false; upload($event.dataTransfer?.files)"
    >
      <MarqueeBox :box="marqueeBox" />
      <p v-if="files.error" class="py-8 text-center text-p-sm text-ink-red-6">{{ files.error }}</p>
      <div v-else-if="!files.items.length && !files.loading" class="flex flex-col items-center gap-2 py-12 text-center">
        <span class="lucide-folder-open size-6 text-ink-gray-4" aria-hidden="true"></span>
        <p class="text-sm text-ink-gray-5">{{ finderQuery().trim() ? `No files match “${finderQuery().trim()}”` : 'This folder is empty' }}</p>
      </div>
      <div class="grid grid-cols-[repeat(auto-fill,minmax(96px,1fr))] gap-1">
        <OSContextMenu v-for="item in files.items" :key="item.name" :options="menuFor(item)">
          <button
            type="button"
            :data-finder-tile="item.name"
            :aria-pressed="isFinderTileSelected(item.name)"
            class="flex flex-col items-center gap-[7px] rounded-6 px-1 py-2.5 outline-none"
            :class="isFinderTileSelected(item.name) ? 'bg-surface-gray-3' : 'hover:bg-surface-gray-2'"
            @click="selectFinderTile(item.name, { additive: $event.metaKey || $event.ctrlKey || $event.shiftKey })"
            @contextmenu="onTileMenu(item)"
            @dblclick="open(item)"
          >
            <img v-if="isPicture(item)" :src="item.file_url!" alt="" loading="lazy" class="size-11 rounded-4 border border-outline-gray-2 bg-surface-base object-cover" />
            <span v-else class="grid size-11 place-items-center text-ink-gray-6"><span :class="iconOf(item)" class="size-8" aria-hidden="true"></span></span>
            <span class="line-clamp-2 max-w-[88px] break-words text-center text-xs leading-snug text-ink-gray-7">{{ item.file_name }}</span>
          </button>
        </OSContextMenu>
      </div>
      <div v-if="files.hasMore" class="mt-4 text-center"><Button label="Load more" :loading="files.loading" @click="loadMoreFiles" /></div>
    </div>
  </div>
</template>
