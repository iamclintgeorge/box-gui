<script setup lang="ts">
import { computed } from 'vue'
import { Select } from 'frappe-ui'
import { useTheme } from '@/appearance/theme'
import SettingsRow from './SettingsRow.vue'

const options = [
  { label: 'System', value: 'system' },
  { label: 'Light', value: 'light' },
  { label: 'Dark', value: 'dark' },
]
const { currentTheme, setTheme } = useTheme()
const theme = computed<string>({ get: () => currentTheme.value, set: setTheme })
</script>

<template>
  <div class="px-[22px] py-3">
    <SettingsRow label="Appearance" description="Choose a light, dark, or system-matched interface">
      <Select v-model="theme" class="flex-shrink-0" :options="options" />
    </SettingsRow>
  </div>
</template>
