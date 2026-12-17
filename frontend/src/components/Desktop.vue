<script setup lang="ts">
// The desktop: wallpaper, app windows, the snap preview, the menu bar and the dock. Owns the
// window-level listeners that drive gestures and keep windows fitted to the screen.
import { onBeforeUnmount, onMounted } from 'vue'
import { state, setScreen } from '@/windows'
import { onPointerMove, endGesture, snapPreview } from '@/gestures'
import { WALLPAPER } from '@/icons'
import MenuBar from './MenuBar.vue'
import Dock from './Dock.vue'
import AppWindow from './AppWindow.vue'

const fit = () => setScreen(window.innerWidth, window.innerHeight)
const LISTENERS: [string, EventListener][] = [
  ['pointermove', onPointerMove as EventListener],
  ['pointerup', endGesture],
  ['pointercancel', endGesture],
  ['blur', endGesture],
  ['resize', fit],
]

onMounted(() => {
  fit()
  for (const [name, listener] of LISTENERS) window.addEventListener(name, listener)
})
onBeforeUnmount(() => {
  for (const [name, listener] of LISTENERS) window.removeEventListener(name, listener)
})
</script>

<template>
  <div class="fixed inset-0 isolate select-none overflow-hidden" :style="{ background: WALLPAPER }">
    <TransitionGroup name="window">
      <AppWindow v-for="win in state.windows" v-show="!win.minimized" :key="win.app.id" :win="win" />
    </TransitionGroup>

    <Transition name="snap">
      <div
        v-if="snapPreview.geometry"
        class="pointer-events-none absolute z-[7000] rounded-[12px] border border-white/45 bg-white/15 backdrop-blur-sm"
        :style="{
          left: `${snapPreview.geometry.x + 6}px`,
          top: `${snapPreview.geometry.y + 6}px`,
          width: `${snapPreview.geometry.w - 12}px`,
          height: `${snapPreview.geometry.h - 12}px`,
        }"
      ></div>
    </Transition>

    <MenuBar />
    <Dock />
  </div>
</template>

<style scoped>
.window-enter-active,
.window-leave-active {
  transition:
    opacity 0.18s ease,
    transform 0.18s cubic-bezier(0.2, 0.8, 0.2, 1);
}
.window-enter-from,
.window-leave-to {
  opacity: 0;
  transform: scale(0.96);
}
.snap-enter-active,
.snap-leave-active {
  transition: opacity 0.15s ease;
}
.snap-enter-from,
.snap-leave-to {
  opacity: 0;
}
</style>
