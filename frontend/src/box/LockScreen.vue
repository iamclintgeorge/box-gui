<script setup lang="ts">
// The macOS-style lock screen: the blurred wallpaper, a large clock, and one password field. The
// Pilot admin password unlocks the desktop; a wrong one shakes the field, as macOS does.
//
// The original Frappe OS "Duotone" wallpaper, blurred.
const WALLPAPER = 'radial-gradient(150% 130% at 12% -10%, #5b54e6 0%, #2c3a9e 42%, #0f7d78 100%)'
import { computed, nextTick, onMounted, ref } from 'vue'
import { reloadPage } from './reload'
import { unlock } from './session'
import { now, lockTimeText, dateText } from './clock'

const password = ref('')
// The code from the user's authenticator app, once Pilot asks for one.
const code = ref('')
const needsCode = ref(false)
const entry = computed({
  get: () => (needsCode.value ? code.value : password.value),
  set: (text) => { (needsCode.value ? code : password).value = text },
})
const busy = ref(false)
const shake = ref(false)
const message = ref('')
const input = ref<HTMLInputElement | null>(null)

onMounted(() => input.value?.focus())

async function submit() {
  if (!entry.value || busy.value) return
  busy.value = true
  message.value = ''
  try {
    const result = await unlock(password.value, code.value)
    if (result.unlocked) await reloadPage()
    else if (result.two_factor_required) needsCode.value = true
    else fail('Incorrect password')
  } catch (error) {
    fail((error as Error).message)
  } finally {
    busy.value = false
    await nextTick() // the field can't take focus while it is disabled
    input.value?.focus()
  }
}

// Escape goes back from the code to the password.
function startOver() {
  needsCode.value = false
  password.value = code.value = message.value = ''
}

async function fail(text: string) {
  message.value = text
  entry.value = ''
  shake.value = false
  await nextTick()
  shake.value = true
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
            v-model="entry"
            :type="needsCode ? 'text' : 'password'"
            :placeholder="needsCode ? 'Enter Code' : 'Enter Password'"
            :autocomplete="needsCode ? 'one-time-code' : 'current-password'"
            :aria-label="needsCode ? 'Two-factor code' : 'Pilot admin password'"
            :disabled="busy"
            class="h-[30px] w-[210px] rounded-full border border-white/25 bg-white/20 px-4 pr-9 text-[13px] text-white outline-none backdrop-blur-xl placeholder:text-white/60 focus:border-white/45 focus:bg-white/25 focus:ring-0"
            @keydown.esc="startOver"
          />
          <button
            v-if="entry && !busy"
            type="submit"
            aria-label="Unlock"
            class="absolute right-[5px] top-[5px] grid size-5 place-items-center rounded-full bg-white/30 hover:bg-white/45"
          >
            <span class="lucide-arrow-right size-3 text-white"></span>
          </button>
          <span v-if="busy" class="lucide-loader-circle absolute right-[7px] top-[7px] size-4 animate-spin text-white/80"></span>
        </div>
        <div class="h-4 text-[12px] text-white/80">{{ message || (needsCode ? 'Code from your authenticator app' : 'Pilot admin password') }}</div>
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
