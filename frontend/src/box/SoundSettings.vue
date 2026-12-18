<script setup lang="ts">
import { computed } from 'vue'
import { Slider, Switch } from 'frappe-ui'
import SettingsRow from '@/components/Settings/SettingsRow.vue'
import { setVolume, system } from './system'

const volume = computed(() => system.host.volume)
</script>

<template>
  <div v-if="volume" class="divide-y divide-outline-gray-1 px-[22px] py-3">
    <SettingsRow label="Volume" :description="`${volume.level}%`">
      <Slider class="w-56" aria-label="Volume" :max="100" :modelValue="[volume.level]" @value-commit="setVolume({ level: $event[0], muted: false })" />
    </SettingsRow>
    <SettingsRow label="Mute">
      <Switch :modelValue="volume.muted" @update:modelValue="setVolume({ ...volume, muted: $event })" />
    </SettingsRow>
  </div>
</template>
