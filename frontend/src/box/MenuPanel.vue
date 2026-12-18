<script setup lang="ts">
// The shell of a menu bar panel: it closes on a click outside or Escape, and takes focus when it
// opens so the keyboard works in it at once.
import { onBeforeUnmount, onMounted, ref } from 'vue'
import { closePanel } from './menu-panels'

defineProps<{ label: string }>()
const panel = ref<HTMLElement | null>(null)

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') closePanel()
}
onMounted(() => {
  panel.value?.focus()
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div class="fixed inset-0 z-[89990]" @pointerdown="closePanel"></div>
  <section
    ref="panel"
    role="dialog"
    :aria-label="label"
    tabindex="-1"
    class="menu-panel absolute right-2 top-10 z-[90001] max-h-[calc(100vh-56px)] w-[340px] overflow-y-auto rounded-6 border border-outline-elevation-2 bg-surface-elevation-2 p-3 text-ink-gray-8 shadow-2xl outline-none"
  >
    <slot />
  </section>
</template>

<style scoped>
.menu-panel {
  animation: panel-in 0.14s cubic-bezier(0.2, 0.8, 0.2, 1);
}
@keyframes panel-in {
  from {
    opacity: 0;
    transform: translateY(-6px);
  }
}
@media (prefers-reduced-motion: reduce) {
  .menu-panel {
    animation: none;
  }
}
</style>
