<script setup lang="ts">
// Dock placement & reveal (ADR-0022), like macOS "Desktop & Dock".
import { computed } from 'vue'
import { Select, Switch } from 'frappe-ui'
import { useOS } from '@/desktop'
import type { DockPosition } from '@/desktop/types'
import SettingsRow from './SettingsRow.vue'

const os = useOS()
const options = [
  { label: 'Bottom', value: 'bottom' },
  { label: 'Left', value: 'left' },
  { label: 'Right', value: 'right' },
]
const position = computed<DockPosition>({ get: () => os.state.dockPosition, set: os.setDockPosition })
</script>

<template>
  <div class="divide-y divide-outline-gray-1 px-[22px] py-3">
    <SettingsRow label="Position on screen">
      <Select v-model="position" class="flex-shrink-0" :options="options" />
    </SettingsRow>
    <SettingsRow label="Automatically hide the dock" description="Slide the dock away until you move to its edge; off keeps it always visible">
      <Switch :modelValue="os.state.dockAutoHide" @update:modelValue="os.setDockAutoHide($event)" />
    </SettingsRow>
  </div>
</template>
