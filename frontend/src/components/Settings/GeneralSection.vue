<script setup lang="ts">
import { computed } from 'vue'
import { Select, Switch } from 'frappe-ui'
import { useOS } from '@/desktop'
import SettingsRow from './SettingsRow.vue'

const os = useOS()
const lockOptions = [5, 10, 15, 30, 60].map((n) => ({ label: `After ${n} minutes`, value: String(n) })).concat({ label: 'Never', value: '0' })
const autoLock = computed({
  get: () => String(os.state.preferences.autoLockMinutes),
  set: (minutes: string) => os.setPreference('autoLockMinutes', Number(minutes)),
})
</script>

<template>
  <div class="divide-y divide-outline-gray-1 px-[22px] py-3">
    <SettingsRow label="Open list rows in a new window" description="Off opens a row in the window you clicked it in">
      <Switch :modelValue="os.state.rowOpenTarget === 'new-window'" @update:modelValue="os.setRowOpenTarget($event ? 'new-window' : 'inline')" />
    </SettingsRow>
    <SettingsRow label="Remember window size" description="Reopen each window at the size and position you last left it">
      <Switch :modelValue="os.state.rememberWindowSize" @update:modelValue="os.setRememberWindowSize($event)" />
    </SettingsRow>
    <SettingsRow label="Do not disturb" description="Keep new notifications in the list without showing them on screen">
      <Switch :modelValue="os.state.preferences.doNotDisturb" @update:modelValue="os.setPreference('doNotDisturb', $event)" />
    </SettingsRow>
    <SettingsRow label="Lock the screen when idle" description="Waits while a form has unsaved changes">
      <Select v-model="autoLock" class="flex-shrink-0" :options="lockOptions" />
    </SettingsRow>
  </div>
</template>
