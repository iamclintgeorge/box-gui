<script setup lang="ts">
// The macOS-style lock screen: the blurred wallpaper, a large clock, and one password field. The
// Pilot admin password unlocks the desktop; a wrong one shakes the field, as macOS does.
//
// The original Frappe OS "Duotone" wallpaper, blurred.
const WALLPAPER = 'radial-gradient(150% 130% at 12% -10%, #5b54e6 0%, #2c3a9e 42%, #0f7d78 100%)'
import { nextTick, onMounted, ref } from 'vue'
import { unlock } from './session'
import { now, lockTimeText, dateText } from './clock'

const password = ref('')
const busy = ref(false)
const shake = ref(false)
const message = ref('')
const input = ref<HTMLInputElement | null>(null)

onMounted(() => input.value?.focus())

async function submit() {
  if (!password.value || busy.value) return
  busy.value = true
  message.value = ''
  try {
    if (await unlock(password.value)) window.location.reload()
    else fail('Incorrect password')
  } catch (error) {
    fail((error as Error).message)
  } finally {
    busy.value = false
  }
}

async function fail(text: string) {
  message.value = text
  password.value = ''
  shake.value = false
  await nextTick()
  shake.value = true
  input.value?.focus()
}
</script>

<template>
  <div class="fixed inset-0 select-none overflow-hidden text-white">
    <div class="absolute inset-[-40px] scale-105 blur-[30px]" :style="{ background: WALLPAPER }"></div>
    <div class="absolute inset-0 bg-black/20"></div>

    <div class="relative flex h-full flex-col items-center">
      <div class="mt-[9vh] text-[22px] font-medium tracking-[0.01em] text-white/85">{{ dateText(now) }}</div>
      <div class="text-[104px] font-semibold leading-none tracking-[-0.03em] text-white/90 [font-feature-settings:'tnum']">
        {{ lockTimeText(now) }}
      </div>

      <form class="mb-[12vh] mt-auto flex flex-col items-center gap-3" @submit.prevent="submit">
        <div class="grid size-[72px] place-items-center rounded-full bg-white/25 shadow-lg ring-1 ring-white/30 backdrop-blur-md">
          <span class="lucide-box size-9 text-white"></span>
        </div>
        <div class="text-[15px] font-semibold text-white/95">Frappe Box</div>
        <div class="relative" :class="{ 'lock-shake': shake }" @animationend="shake = false">
          <input
            ref="input"
            v-model="password"
            type="password"
            placeholder="Enter Password"
            autocomplete="current-password"
            aria-label="Pilot admin password"
            :disabled="busy"
            class="h-[30px] w-[210px] rounded-full border border-white/25 bg-white/20 px-4 pr-9 text-[13px] text-white outline-none backdrop-blur-xl placeholder:text-white/60 focus:border-white/45 focus:bg-white/25 focus:ring-0"
          />
          <button
            v-if="password && !busy"
            type="submit"
            aria-label="Unlock"
            class="absolute right-[5px] top-[5px] grid size-5 place-items-center rounded-full bg-white/30 hover:bg-white/45"
          >
            <span class="lucide-arrow-right size-3 text-white"></span>
          </button>
          <span v-if="busy" class="lucide-loader-circle absolute right-[7px] top-[7px] size-4 animate-spin text-white/80"></span>
        </div>
        <div class="h-4 text-[12px] text-white/80">{{ message || 'Pilot admin password' }}</div>
      </form>
    </div>
  </div>
</template>

<style scoped>
.lock-shake {
  animation: shake 0.42s cubic-bezier(0.36, 0.07, 0.19, 0.97);
}
@keyframes shake {
  10%, 90% { transform: translateX(-2px); }
  20%, 80% { transform: translateX(4px); }
  30%, 50%, 70% { transform: translateX(-8px); }
  40%, 60% { transform: translateX(8px); }
}
</style>
