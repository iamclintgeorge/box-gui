<script setup lang="ts">
// The screen's resolution and scale. A setting the screen can't show would leave the user with a black
// screen, so a change goes back by itself unless it is kept.
import { computed, onBeforeUnmount, ref } from 'vue'
import { Button, ErrorMessage, Select } from 'frappe-ui'
import SettingsRow from '@/components/Settings/SettingsRow.vue'
import { setScreen, system } from './system'

const KEEP_WITHIN_SECONDS = 15
const screen = computed(() => system.host.display)
const modes = computed(() => (screen.value?.modes ?? []).map((mode) => ({ label: mode.replace('x', ' × '), value: mode })))
const scales = computed(() => (screen.value?.scales ?? []).map((scale) => ({ label: `${scale * 100}%`, value: String(scale) })))
const before = ref<{ mode: string; scale: number } | null>(null)
const left = ref(0)
const error = ref('')
let timer = 0

async function change(mode: string, scale: number) {
  const old = { mode: screen.value!.mode!, scale: screen.value!.scale }
  error.value = ''
  try {
    await setScreen(mode, scale)
  } catch (e) {
    error.value = (e as Error).message
    return
  }
  before.value ??= old
  left.value = KEEP_WITHIN_SECONDS
  clearInterval(timer)
  timer = window.setInterval(() => { left.value -= 1; if (left.value <= 0) goBack() }, 1000)
}
function keep() {
  clearInterval(timer)
  before.value = null
}
function goBack() {
  const old = before.value
  keep()
  if (old) setScreen(old.mode, old.scale).catch((e) => { error.value = e.message })
}
onBeforeUnmount(() => { if (before.value) goBack() })
</script>

<template>
  <div v-if="screen" class="divide-y divide-outline-gray-1 px-[22px] py-3">
    <SettingsRow label="Resolution" :description="screen.name">
      <Select class="flex-shrink-0" :options="modes" :modelValue="screen.mode" @update:modelValue="change($event, screen.scale)" />
    </SettingsRow>
    <SettingsRow label="Text and window size">
      <Select class="flex-shrink-0" :options="scales" :modelValue="String(screen.scale)" @update:modelValue="change(screen.mode!, Number($event))" />
    </SettingsRow>
    <SettingsRow v-if="before" label="Keep this setting?" :description="`Going back in ${left} seconds`">
      <Button label="Go back" @click="goBack" />
      <Button label="Keep" variant="solid" @click="keep" />
    </SettingsRow>
    <ErrorMessage v-if="error" class="pt-3" :message="error" />
  </div>
</template>
