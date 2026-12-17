<script setup lang="ts">
// One app window, in the original Frappe OS chrome: a 10px rounded card with a hairline ring, a
// title bar with traffic lights, and the app's page in a frame. Geometry changes animate, except
// while the window is being dragged or resized.
import { computed } from 'vue'
import { state, close, minimize, toggleMaximize, focus } from '@/windows'
import { startMove, startResize } from '@/gestures'
import type { AppWindow } from '@/windows'
import type { Edge } from '@/gestures'

const props = defineProps<{ win: AppWindow }>()

const active = computed(() => state.activeId === props.win.app.id)
const RING = '0 0 0 1px var(--outline-gray-2)'
const SHADOW_ACTIVE = `${RING}, 0 16px 40px -16px rgba(20,16,50,0.45), 0 4px 12px -6px rgba(0,0,0,0.25)`
const SHADOW_INACTIVE = `${RING}, 0 10px 28px -18px rgba(20,16,50,0.35)`

const frameStyle = computed(() => {
  const g = props.win.geometry
  return {
    left: `${g.x}px`,
    top: `${g.y}px`,
    width: `${g.w}px`,
    height: `${g.h}px`,
    zIndex: props.win.z,
    borderRadius: props.win.maximized ? '0' : '10px',
    boxShadow: active.value ? SHADOW_ACTIVE : SHADOW_INACTIVE,
  }
})

const EDGES: { edge: Edge; class: string }[] = [
  { edge: 'n', class: 'top-[-3px] inset-x-2 h-[6px] cursor-ns-resize' },
  { edge: 's', class: 'bottom-[-3px] inset-x-2 h-[6px] cursor-ns-resize' },
  { edge: 'e', class: 'right-[-3px] inset-y-2 w-[6px] cursor-ew-resize' },
  { edge: 'w', class: 'left-[-3px] inset-y-2 w-[6px] cursor-ew-resize' },
  { edge: 'ne', class: 'right-[-4px] top-[-4px] size-3 cursor-nesw-resize' },
  { edge: 'nw', class: 'left-[-4px] top-[-4px] size-3 cursor-nwse-resize' },
  { edge: 'se', class: 'right-[-4px] bottom-[-4px] size-3 cursor-nwse-resize' },
  { edge: 'sw', class: 'left-[-4px] bottom-[-4px] size-3 cursor-nesw-resize' },
]

const dot = 'grid size-3 place-items-center rounded-full bg-surface-gray-5 transition-colors'
const glyph = 'size-[9px] text-ink-gray-8 opacity-0 transition-opacity group-hover:opacity-60'
</script>

<template>
  <div
    class="absolute flex flex-col overflow-hidden bg-surface-base"
    :class="{ 'window-animate': !state.gesture }"
    :style="frameStyle"
    @pointerdown="focus(win.app.id)"
  >
    <div
      class="relative flex h-11 flex-shrink-0 cursor-default select-none items-center gap-2 bg-surface-menu-bar px-2.5 shadow-[inset_0_-1px_0_var(--outline-gray-1)]"
      @pointerdown="startMove(win.app.id, $event)"
      @dblclick="toggleMaximize(win.app.id)"
    >
      <span class="group mr-1.5 flex items-center gap-2" @pointerdown.stop>
        <button :class="dot" class="group-hover:bg-surface-red-6" title="Close" @click="close(win.app.id)">
          <span class="lucide-x" :class="glyph"></span>
        </button>
        <button :class="dot" class="group-hover:bg-surface-yellow-6" title="Minimize" @click="minimize(win.app.id)">
          <span class="lucide-minus" :class="glyph"></span>
        </button>
        <button :class="dot" class="group-hover:bg-surface-green-6" :title="win.maximized ? 'Restore' : 'Zoom'" @click="toggleMaximize(win.app.id)">
          <span :class="[glyph, win.maximized ? 'lucide-chevrons-right-left' : 'lucide-chevrons-left-right']" class="rotate-45"></span>
        </button>
      </span>
      <span class="truncate text-[12.5px] font-semibold" :class="active ? 'text-ink-gray-8' : 'text-ink-gray-5'">{{ win.app.title }}</span>
    </div>

    <div class="relative min-h-0 flex-1">
      <iframe :src="win.app.url" :title="win.app.title" class="block size-full border-0 bg-surface-base"></iframe>
      <!-- A frame swallows the pointer, so an inactive window or a gesture in progress puts a
           clear layer on top: a click focuses the window and a drag never gets lost. -->
      <div v-if="!active || state.gesture" class="absolute inset-0"></div>
    </div>

    <template v-if="!win.maximized">
      <div v-for="handle in EDGES" :key="handle.edge" class="absolute z-10" :class="handle.class" @pointerdown="startResize(win.app.id, handle.edge, $event)"></div>
    </template>
  </div>
</template>

<style scoped>
.window-animate {
  transition:
    left 0.22s cubic-bezier(0.2, 0.8, 0.2, 1),
    top 0.22s cubic-bezier(0.2, 0.8, 0.2, 1),
    width 0.22s cubic-bezier(0.2, 0.8, 0.2, 1),
    height 0.22s cubic-bezier(0.2, 0.8, 0.2, 1),
    border-radius 0.22s ease;
}
</style>
