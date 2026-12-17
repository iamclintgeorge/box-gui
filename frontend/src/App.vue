<script setup lang="ts">
// Locked until the Pilot admin password is entered; then the desktop.
import { onMounted } from 'vue'
import { session, checkSession } from '@/session'
import LockScreen from './components/LockScreen.vue'
import Desktop from './components/Desktop.vue'

onMounted(checkSession)
</script>

<template>
  <Transition name="unlock" mode="out-in">
    <Desktop v-if="session.unlocked" />
    <LockScreen v-else-if="session.checked" />
  </Transition>
</template>

<style>
html,
body {
  margin: 0;
  overflow: hidden;
  background: #111;
}
.unlock-enter-active,
.unlock-leave-active {
  transition:
    opacity 0.35s ease,
    filter 0.35s ease;
}
.unlock-enter-from,
.unlock-leave-to {
  opacity: 0;
  filter: blur(8px);
}
</style>
