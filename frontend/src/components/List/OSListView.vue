<script setup lang="ts">
// frappe-ui ListView wrapper for Frappe OS. Renders the render-ready columns it is given
// (the live wire columns with the dedicated indicator column folded in by the host, ADR-0028)
// and classifies each cell via `cellKind` into the four kinds the `#cell` slot draws: the
// dedicated indicator column resolves the whole row to a status pill, the title column renders
// primary, a person Link renders an avatar, everything else plain. Rows come from
// the records store (the host stays the single coherent cache) — ListView is presentation
// only. Selection is live (selectable) and emitted; bulk actions are deferred. Loading/
// error are owned here; ListView owns only the empty state. Row click opens a form window
// via `onOpen` — the OS opens windows, not router routes, so we use options.onRowClick.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Button, Avatar } from 'frappe-ui'
// frappe-ui 1.x keeps the ListView family in its experimental entry.
import { ListView, ListHeader, ListRows, ListSelectBanner } from 'frappe-ui/experimental'
import StatusPill from '../StatusPill.vue'
import OSContextMenu from '../OSContextMenu.vue'
import { cellKind } from './list-columns'
import { isTextEntry } from '@/actions/shortcuts'
import { quickLook } from '@/desktop/quick-look'
// These feed defineProps, so import from concrete modules, not the @/types barrel (its
// `export *` breaks @vue/compiler-sfc's macro resolver — see DoctypeView.vue).
import type { DoctypeMeta } from '@/config/types'
import type { IndicatorSpec } from '@/indicators/types'
import type { ToolbarItem } from '@/actions/toolbar'
import type { ListViewColumn } from './types'
import type { FrappeDoc } from '@/data/types'

const props = withDefaults(defineProps<{
  doctype: string
  columns?: ListViewColumn[] // render-ready columns (view.columns.wire)
  rows?: FrappeDoc[]
  meta?: DoctypeMeta | null
  spec?: IndicatorSpec | null // live Record-indicator spec (ADR-0028) — themes the status cell
  titleField?: string // live meta title_field — its column renders primary
  loading?: boolean
  error?: string | null
  onOpen?: (doctype: string, name: string) => void // left-click: follows the row open-target preference
  onOpenInline?: (doctype: string, name: string) => void // context-menu "Open": always same window
  onOpenNewWindow?: (doctype: string, name: string) => void
  selectionActions?: ToolbarItem[] // bulk verbs for the selection/bulk bar, projected by the host from toolbarItems(LIST_SELECTION)
}>(), {
  columns: () => [],
  rows: () => [],
  selectionActions: () => [],
})

const emit = defineEmits<{
  'update:selections': [Set<unknown>]
  // A column-header drag-resize, re-emitted up to the host's shared column state (ADR-0006).
  'column-width-updated': [{ key: string; width: string }]
  // Double-click a resizer → clear that column's fixed width so it flexes to fill again.
  'column-width-reset': [{ key: string }]
  // The row scroller's live scrollTop, so the host can persist it as ephemeral Working state
  // (ADR-0029) and reopen the list where the user left it after visiting a record.
  scroll: [number]
}>()

// frappe-ui's ListRows is the sole scroller (its root `.overflow-y-auto`) but exposes no ref or
// scroll event, so the host reaches it through this wrapper: query the scroller under our container,
// re-emit its scrollTop (scroll doesn't bubble — the template uses a CAPTURE listener), and expose
// an imperative restore the host calls once the persisted window has loaded.
const container = ref<HTMLElement | null>(null)
const scroller = (): HTMLElement | null => container.value?.querySelector('.overflow-y-auto') ?? null
function onScroll() { emit('scroll', scroller()?.scrollTop ?? 0) }
function restoreScroll(top: number): void { const el = scroller(); if (el) el.scrollTop = top }
defineExpose({ restoreScroll })

// frappe-ui's `ListHeaderItem` binds drag-resize to the resizer's `mousedown` but exposes
// neither a dblclick nor its `startResizing`, so we delegate the double-click-to-reset
// gesture on the header grid: map the double-clicked resizer to its column by index (the
// selectable checkbox has no resizer, so resizers run 1:1 with `columns`) and ask the host
// to drop that column's width.
function onResizerDoubleClick(event: MouseEvent) {
  const resizer = (event.target as HTMLElement).closest('.cursor-col-resize')
  const header = resizer?.closest('.grid')
  if (!resizer || !header) return
  const index = Array.from(header.querySelectorAll('.cursor-col-resize')).indexOf(resizer)
  const column = props.columns[index]
  if (column) emit('column-width-reset', { key: column.key })
}

// The per-record cell context (ADR-0028): the title field that renders primary, and the spec the
// dedicated indicator column resolves the whole row through. Derived live, not curated.
const cellContext = computed(() => ({
  titleField: props.titleField,
  spec: props.spec,
}))

// Right-click a row → a small menu offering the two built-in opens (ADR-0017): Open (same
// window) and Open in New Window (a fresh app instance). Both are explicit and ALWAYS offered
// regardless of the left-click open-target preference (ADR-0018) — the context menu is the
// per-row escape hatch. Direct core row behaviour, deliberately NOT routed through the Command/
// Action model — Context has no selection and Handlers can't carry the clicked row (see ADR-0017).
// The record under the last right-click, resolved from the event (rowNameFromEvent) so the
// container-level menu can name it. Set in the capture-phase handler BEFORE OSContextMenu (reka,
// bubble phase) opens, so its options are ready; a right-click that hits no row blocks the menu.
const rowName = ref<string | null>(null)

// Resolve the record under a right-click anywhere in the list — cell text, an empty "—"
// cell, or the gaps/padding between cells — without coupling to ListView's internal markup.
// Every cell carries `data-row-name`; climb from the event target to the first ancestor whose
// cells all share ONE name (that element IS a single row's grid). The multi-row scroll
// container holds many names, so a click below the rows resolves to nothing.
const rowNameFromEvent = (e: MouseEvent): string | null => nameFrom(e.target as HTMLElement | null)
function nameFrom(el: HTMLElement | null): string | null {
  while (el && el !== container.value) {
    if (el.dataset?.rowName) return el.dataset.rowName
    const cells = el.querySelectorAll<HTMLElement>('[data-row-name]')
    if (cells.length) {
      const names = new Set([...cells].map((c) => c.dataset.rowName))
      if (names.size === 1) return [...names][0]!
    }
    el = el.parentElement
  }
  return null
}
// Capture phase (fires before reka's bubble-phase open): resolve the row and stash its name. A
// right-click that resolves no row prevents the native menu AND stops propagation, so reka never
// opens an empty menu below the rows.
function onRowContextMenu(e: MouseEvent) {
  const name = rowNameFromEvent(e)
  if (!name) { e.preventDefault(); e.stopPropagation(); rowName.value = null; return }
  rowName.value = name
}
const rowMenuItems = computed(() => {
  const name = rowName.value
  if (!name) return []
  return [
    { label: 'Quick Look', icon: 'lucide-eye', onClick: () => quickLook({ doctype: props.doctype, name }) },
    { label: 'Open', icon: 'lucide-square-arrow-out-up-right', onClick: () => (props.onOpenInline || props.onOpen)?.(props.doctype, name) },
    { label: 'Open in New Window', icon: 'lucide-app-window', onClick: () => props.onOpenNewWindow?.(props.doctype, name) },
  ]
})

// Space looks at the row under the pointer, or the one the keyboard is on.
const pointed = ref<string | null>(null)
function onKey(e: KeyboardEvent) {
  if (e.key !== ' ' || e.defaultPrevented) return
  const focused = document.activeElement
  const inRow = focused instanceof HTMLElement && container.value?.contains(focused) && !['checkbox'].includes(focused.getAttribute('type') ?? focused.getAttribute('role') ?? '')
  const name = (inRow && nameFrom(focused as HTMLElement)) || (isTextEntry(focused) ? null : pointed.value)
  if (!name) return
  e.preventDefault()
  quickLook({ doctype: props.doctype, name })
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const options = computed(() => ({
  selectable: true,
  showTooltip: true,
  resizeColumn: true,
  onRowClick: (row: FrappeDoc) => props.onOpen?.(props.doctype, row.name),
  emptyState: {
    title: 'No records',
    description: `No ${props.meta?.label || props.doctype} records yet.`,
  },
}))
</script>

<template>
  <!-- Bounded flex column so only the rows scroll (CRM-parity, matches ListViewShell): the
       table region takes the remaining height and clips, and the list's own `ListRows`
       (`overflow-y-auto`) is the sole scroller — the `ListHeader` above it stays fixed. -->
  <OSContextMenu :options="rowMenuItems">
  <div ref="container" class="flex min-h-0 flex-1 flex-col overflow-hidden px-3 py-1"
       @contextmenu.capture="onRowContextMenu" @pointermove.passive="pointed = rowNameFromEvent($event)" @pointerleave="pointed = null" @scroll.capture.passive="onScroll">
    <div v-if="error" class="px-[14px] py-[34px] text-center text-[13px] text-ink-red-6">{{ error }}</div>
    <div v-else-if="!rows.length && loading" class="px-[14px] py-[34px] text-center text-[13px] text-ink-gray-4">Loading…</div>
    <ListView
      v-else
      :columns="columns"
      :rows="rows"
      row-key="name"
      :options="options"
      class="min-h-0"
      @update:selections="emit('update:selections', $event)"
    >
      <!-- Explicit composition: frappe-ui's `ListView` does NOT re-emit `columnWidthUpdated`,
           so we place `ListHeader` to catch the header drag-resize ourselves and re-emit it
           up to the host's shared column state (ADR-0006). `ListRows` keeps the default row
           rendering, which still consumes the `#cell` slot below via `ListView`'s provide. -->
      <ListHeader
        @column-width-updated="emit('column-width-updated', $event)"
        @dblclick="onResizerDoubleClick"
      />
      <ListRows />
      <!-- Overriding the default slot drops frappe-ui's built-in selection banner, so we
             re-add it here; it reads the shared `list` provide and shows on selection. The
             `#actions` slot draws the OS bulk verbs (projected by the host from
             toolbarItems(LIST_SELECTION)). Firing a verb also clears the selection via the
             banner's own `unselectAll` — that empties frappe-ui's Set, whose `update:selections`
             emit clears the OS store, drops `context.selection`, and hides the bar. -->
      <ListSelectBanner>
        <template #actions="{ unselectAll }">
          <div class="flex items-center gap-2">
            <Button
              v-for="item in selectionActions"
              :key="item.label"
              :label="item.label"
              @click="() => { item.onClick(); unselectAll() }"
            />
          </div>
        </template>
      </ListSelectBanner>
      <!-- `data-row-name` on every cell lets the container-level contextmenu resolve the
           clicked record from anywhere in the row (see rowNameFromEvent). -->
      <template #cell="{ column, item, row }">
        <!-- frappe-ui renders a route-less row as a <button>, which centres its content; the cell
             sets its own alignment so text stays left (right for right-aligned columns). -->
        <span
          :data-row-name="row.name"
          class="flex w-full min-w-0 items-center"
          :class="column.align === 'right' ? 'justify-end text-right' : 'justify-start text-left'"
        >
          <template v-for="cell in [cellKind(row, column, cellContext)]" :key="column.key">
            <StatusPill v-if="cell.kind === 'status'" :value="cell.display" :theme="cell.theme" />
            <span v-else-if="cell.kind === 'primary'" class="text-base font-medium text-ink-gray-8">{{ cell.display }}</span>
            <span v-else-if="cell.kind === 'avatar'" class="inline-flex items-center gap-1.5 text-base text-ink-gray-7">
              <Avatar :label="cell.label" size="sm" />{{ cell.label }}
            </span>
            <span v-else class="text-base text-ink-gray-7">{{ cell.display }}</span>
          </template>
        </span>
      </template>
    </ListView>
  </div>
  </OSContextMenu>
</template>
