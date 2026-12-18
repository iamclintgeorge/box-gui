<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { secondsLeft } from './idle-lock'

const cover = ref<HTMLElement | null>(null)
// Focus must leave a framed page, or a key pressed there would not stop the lock.
watch(() => secondsLeft.value !== null, async (isOpen) => {
  if (!isOpen) return
  await nextTick()
  cover.value?.focus()
})
</script>

<template>
  <div v-if="secondsLeft !== null" ref="cover" tabindex="-1" role="alertdialog" aria-label="The screen is about to lock"
    class="fixed inset-0 z-[96000] grid place-items-center bg-black/60 text-white outline-none backdrop-blur-sm">
    <div class="text-center">
      <div class="text-2xl">Locking in {{ secondsLeft }} seconds</div>
      <p class="mt-2 text-p-base text-white/70">Move the pointer or press a key to stay.</p>
    </div>
  </div>
</template>
