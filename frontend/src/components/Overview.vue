<script setup lang="ts">
// The overview's own layer: a dimmed wallpaper under the shrunken windows, and over them the click
// targets, names and the row of desktops. A window can be dragged onto a desktop to move it there.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Button } from 'frappe-ui'
import { useOS } from '@/desktop'
import { MAX_SPACES } from '@/desktop/spaces'
import { windowView } from '@/desktop/window-view'

const os = useOS()
const tiles = computed(() =>
  os.shownWindows().map((win) => ({ ...windowView(win), place: os.overviewPlaces.value[win.id] })).filter((tile) => tile.place),
)
const spaces = computed(() => Array.from({ length: os.state.spaces }, (_, index) => ({
  index, count: os.state.windows.filter((w) => os.spaceOf(w.id) === index && !os.geoMap.value[w.id]?.min).length,
})))

const drag = ref<{ id: string; sx: number; sy: number; dx: number; dy: number; over: number | null } | null>(null)
const spaceAt = (x: number, y: number): number | null => {
  const target = document.elementsFromPoint(x, y).map((el) => (el as HTMLElement).closest<HTMLElement>('[data-space]')).find(Boolean)
  return target ? Number(target.dataset.space) : null
}
function onDown(id: string, e: PointerEvent) {
  if (e.button !== 0) return
  ;(e.currentTarget as Element).setPointerCapture(e.pointerId)
  drag.value = { id, sx: e.clientX, sy: e.clientY, dx: 0, dy: 0, over: null }
}
function onMove(e: PointerEvent) {
  const d = drag.value
  if (!d) return
  Object.assign(d, { dx: e.clientX - d.sx, dy: e.clientY - d.sy, over: spaceAt(e.clientX, e.clientY) })
}
function onUp() {
  const d = drag.value
  drag.value = null
  if (!d) return
  if (d.over !== null) os.moveToSpace(d.id, d.over)
  else if (Math.hypot(d.dx, d.dy) < 5) open(d.id)
}
function open(id: string) {
  os.closeOverview()
  os.activateWin(id)
}
function goTo(index: number) {
  if (index === os.state.space) os.closeOverview()
  else os.goToSpace(index)
}

function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  e.stopPropagation()
  os.closeOverview()
}
onMounted(() => window.addEventListener('keydown', onKey, { capture: true }))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, { capture: true }))
</script>

<template>
  <div class="absolute inset-0 z-[85000]" role="dialog" aria-label="All windows" @click.self="os.closeOverview()">
    <div class="absolute inset-x-0 top-11 flex justify-center gap-3" @click.self="os.closeOverview()">
      <div v-for="space in spaces" :key="space.index" class="group relative" :data-space="space.index">
        <button
          type="button"
          class="flex h-[78px] w-[132px] cursor-pointer flex-col items-center justify-center gap-1.5 rounded-5 bg-white/15 text-white backdrop-blur-md hover:bg-white/25"
          :class="drag?.over === space.index ? 'ring-2 ring-white' : space.index === os.state.space ? 'ring-2 ring-white/60' : ''"
          :aria-current="space.index === os.state.space ? 'true' : undefined"
          @click="goTo(space.index)"
        >
          <span class="text-sm-medium">Desktop {{ space.index + 1 }}</span>
          <span class="text-xs text-white/70">{{ space.count === 1 ? '1 window' : `${space.count} windows` }}</span>
        </button>
        <button v-if="spaces.length > 1" type="button" :aria-label="`Remove desktop ${space.index + 1}`"
          class="absolute -right-1.5 -top-1.5 grid size-5 cursor-pointer place-items-center rounded-full bg-surface-gray-9 text-ink-base opacity-0 focus:opacity-100 group-hover:opacity-100"
          @click="os.removeSpace(space.index)">
          <span class="lucide-x size-3" aria-hidden="true"></span>
        </button>
      </div>
      <button v-if="spaces.length < MAX_SPACES" type="button" aria-label="Add a desktop"
        class="grid h-[78px] w-11 cursor-pointer place-items-center rounded-5 bg-white/10 text-white hover:bg-white/25" @click="os.addSpace()">
        <span class="lucide-plus size-5" aria-hidden="true"></span>
      </button>
    </div>

    <p v-if="!tiles.length" class="pointer-events-none absolute inset-x-0 top-1/2 text-center text-lg text-white/80">No open windows on this desktop</p>
    <div
      v-for="tile in tiles"
      :key="tile.id"
      class="group absolute"
      :style="{ left: tile.place.x + 'px', top: tile.place.y + 'px', width: tile.place.w + 'px', height: tile.place.h + 'px' }"
    >
      <button
        type="button"
        class="absolute inset-0 cursor-pointer touch-none rounded-[10px] ring-white/80 hover:ring-4 focus-visible:ring-4"
        :class="{ 'bg-white/30': drag?.id === tile.id && (drag.dx || drag.dy) }"
        :aria-label="`${tile.title}: ${tile.detail}`"
        @pointerdown="onDown(tile.id, $event)" @pointermove="onMove" @pointerup="onUp" @pointercancel="drag = null"
        @keydown.enter.prevent="open(tile.id)"
      ></button>
      <span class="pointer-events-none absolute inset-x-0 -bottom-7 truncate text-center text-sm-medium text-white [text-shadow:0_1px_4px_rgba(0,0,0,.6)]">{{ tile.detail }}</span>
      <Button class="!absolute -left-2 -top-2 opacity-0 focus:opacity-100 group-hover:opacity-100" variant="solid" icon="lucide-x" :aria-label="`Close ${tile.detail}`" @click="os.requestCloseWin(tile.id)" />
    </div>
    <!-- what is being dragged to another desktop follows the pointer -->
    <div v-if="drag && (drag.dx || drag.dy)" class="pointer-events-none fixed z-10 rounded-5 bg-surface-gray-10 px-3 py-2 text-sm text-ink-base shadow-xl"
      :style="{ left: drag.sx + drag.dx + 12 + 'px', top: drag.sy + drag.dy + 12 + 'px' }">{{ tiles.find((tile) => tile.id === drag!.id)?.detail }}</div>
  </div>
</template>
