<script setup lang="ts">
// The half of the screen left over after a snap, offering the other windows on this desktop.
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { useOS } from '@/desktop'
import { tileRect } from '@/desktop/tiling'
import { windowView } from '@/desktop/window-view'
import AppIconTile from './AppIconTile.vue'

const os = useOS()
const offer = computed(() => os.state.snapAssist!)
const rect = computed(() => tileRect(offer.value.tile, os.desktopRef.w, os.desktopRef.h))
const choices = computed(() => {
  const z = (id: string) => os.geoMap.value[id]?.z ?? 0
  return os.shownWindows().filter((w) => w.id !== offer.value.beside).sort((a, b) => z(b.id) - z(a.id)).map(windowView)
})

const list = ref<HTMLElement | null>(null)
function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') os.dismissSnapAssist()
}
onMounted(async () => {
  window.addEventListener('keydown', onKey)
  await nextTick()
  list.value?.querySelector('button')?.focus()
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="absolute inset-0 z-[79000]" @pointerdown.self="os.dismissSnapAssist()">
    <div
      role="dialog"
      aria-label="Choose a window for the other half"
      class="absolute grid place-content-center border border-white/30 bg-black/30 p-6 backdrop-blur-xl"
      :style="{ left: rect.x + 'px', top: rect.y + 'px', width: rect.w + 'px', height: rect.h + 'px' }"
      @pointerdown.self="os.dismissSnapAssist()"
    >
      <div ref="list" class="flex max-w-[480px] flex-wrap justify-center gap-2">
        <button v-for="choice in choices" :key="choice.id" type="button"
          class="flex w-[140px] cursor-pointer flex-col items-center gap-2.5 rounded-6 p-3 text-white hover:bg-white/20 focus-visible:bg-white/20" @click="os.chooseForHalf(choice.id)">
          <AppIconTile :size="56" radius="rounded-[13px]" glyph="size-[26px]" :logo="choice.logo" :icon="choice.icon" :label="choice.title" />
          <span class="max-w-full truncate text-sm">{{ choice.detail }}</span>
        </button>
      </div>
    </div>
  </div>
</template>
