<script setup lang="ts">
// The macOS-style dock: a frosted tray at the bottom, one icon per launchable app. Icons lift on
// hover, show their name above, and carry a dot while the app has a window open.
import { session } from '@/session'
import { state, findWindow, openApp, focus } from '@/windows'
import { iconFor } from '@/icons'
import type { LaunchApp } from '@/windows'

function launch(app: LaunchApp) {
  const win = findWindow(app.id)
  if (win && !win.minimized && state.activeId !== app.id) focus(app.id)
  else openApp(app)
}
</script>

<template>
  <div class="pointer-events-none fixed inset-x-0 bottom-2 z-[8000] flex justify-center">
    <div
      class="pointer-events-auto flex items-end gap-2 rounded-[18px] border border-white/20 px-2.5 pb-1.5 pt-2"
      style="background: rgba(255, 255, 255, 0.18); backdrop-filter: blur(24px) saturate(180%); box-shadow: 0 10px 30px -10px rgba(0, 0, 0, 0.45)"
    >
      <button v-for="app in session.apps" :key="app.id" class="dock-item group relative flex flex-col items-center" @click="launch(app)">
        <span
          class="pointer-events-none absolute -top-9 whitespace-nowrap rounded-md px-2.5 py-1 text-[12px] text-white opacity-0 transition-opacity group-hover:opacity-100"
          style="background: rgba(30, 30, 34, 0.75); backdrop-filter: blur(12px)"
          >{{ app.title }}</span
        >
        <span
          class="grid size-[50px] place-items-center rounded-[12px] shadow-md ring-1 ring-black/10 transition-transform duration-150 ease-out group-hover:-translate-y-1.5 group-hover:scale-110"
          :style="{ background: iconFor(app.kind).background }"
        >
          <span class="size-[26px] text-white" :class="iconFor(app.kind).glyph"></span>
        </span>
        <span class="mt-1 size-1 rounded-full" :class="findWindow(app.id) ? 'bg-white/85' : 'bg-transparent'"></span>
      </button>
    </div>
  </div>
</template>
