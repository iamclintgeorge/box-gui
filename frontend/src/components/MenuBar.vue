<script setup lang="ts">
// The frosted, macOS-style menu bar: the Box menu (lock), the front app's name, and the clock.
import { computed, ref } from 'vue'
import { state, findWindow } from '@/windows'
import { lock } from '@/session'
import { now, menuBarText } from '@/clock'

const menuOpen = ref(false)
const activeTitle = computed(() => (state.activeId ? findWindow(state.activeId)?.app.title : null) ?? 'Frappe Box')

async function lockScreen() {
  menuOpen.value = false
  await lock()
}
</script>

<template>
  <div
    class="fixed inset-x-0 top-0 z-[9000] flex h-[30px] select-none items-center gap-1 px-3 text-[13px] text-white"
    style="
      background: rgba(20, 20, 24, 0.28);
      backdrop-filter: blur(24px) saturate(180%);
      -webkit-backdrop-filter: blur(24px) saturate(180%);
      box-shadow: inset 0 -1px 0 rgba(255, 255, 255, 0.08);
    "
  >
    <div class="relative">
      <button
        aria-label="Box menu"
        class="grid h-[22px] w-8 place-items-center rounded-md hover:bg-white/20"
        :class="{ 'bg-white/20': menuOpen }"
        @click="menuOpen = !menuOpen"
      >
        <span class="lucide-box size-[15px]"></span>
      </button>
      <div
        v-if="menuOpen"
        class="absolute left-0 top-[26px] min-w-[200px] rounded-[10px] border border-white/20 p-[5px] text-ink-gray-8 shadow-2xl"
        style="background: rgba(246, 246, 248, 0.82); backdrop-filter: blur(30px) saturate(180%)"
      >
        <button class="menu-item" @click="lockScreen">Lock Screen</button>
      </div>
    </div>
    <span class="px-2 font-semibold">{{ activeTitle }}</span>
    <span class="flex-1"></span>
    <span class="px-2 font-medium tabular-nums">{{ menuBarText(now) }}</span>
  </div>
  <div v-if="menuOpen" class="fixed inset-0 z-[8999]" @pointerdown="menuOpen = false"></div>
</template>

<style scoped>
.menu-item {
  display: block;
  width: 100%;
  border-radius: 6px;
  padding: 4px 10px;
  text-align: left;
}
.menu-item:hover {
  background: #2563eb;
  color: white;
}
</style>
