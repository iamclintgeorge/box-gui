<script setup lang="ts">
// The Control Centre: quick switches, sound, the network, how busy the box is, and what needs an
// update. A part the machine doesn't have, or Box GUI may not control, is left out.
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { Button, Progress, Slider } from 'frappe-ui'
import { useTheme } from '@/appearance/theme'
import { useOS } from '@/desktop'
import { logout } from '@/data/session'
import { getUpdates, percent, setVolume, sizeText, system, watchSystem } from './system'
import type { Updates } from './system'
import { closePanel } from './menu-panels'
import MenuPanel from './MenuPanel.vue'

const os = useOS()
const { isDark, setTheme } = useTheme()
const host = computed(() => system.host)
const updates = ref<Updates | null>(null)

let stop = () => {}
onMounted(async () => {
  stop = watchSystem()
  updates.value = await getUpdates().catch(() => null)
})
onBeforeUnmount(() => stop())

const toggles = computed(() => [
  { label: 'Dark mode', icon: 'lucide-moon', on: isDark.value, flip: () => setTheme(isDark.value ? 'light' : 'dark') },
  {
    label: 'Do not disturb', icon: 'lucide-bell-off', on: os.state.preferences.doNotDisturb,
    flip: () => os.setPreference('doNotDisturb', !os.state.preferences.doNotDisturb),
  },
  { label: 'Full screen', icon: 'lucide-maximize', on: os.isFullscreen.value, flip: () => os.toggleFullscreen() },
  { label: 'Lock screen', icon: 'lucide-lock', on: false, flip: () => { closePanel(); void logout() } },
])

const usage = computed(() => {
  const m = system.metrics
  if (!m) return []
  return [
    { label: 'Processor', value: Math.round(m.cpu_percent ?? 0), detail: `${Math.round(m.cpu_percent ?? 0)}%` },
    { label: 'Memory', value: percent(m.memory), detail: `${sizeText(m.memory.used)} of ${sizeText(m.memory.total)}` },
    { label: 'Storage', value: percent(m.disk), detail: `${sizeText(m.disk.used)} of ${sizeText(m.disk.total)}` },
  ]
})

const updateText = computed(() => {
  if (!updates.value) return ''
  const names = [...(updates.value.pilot ? ['Pilot'] : []), ...updates.value.apps]
  if (!names.length) return ''
  return names.length > 2 ? `${names.length} updates are ready` : `${names.join(' and ')} can be updated`
})

const networkText = computed(() => {
  const network = host.value.network
  return network?.name ?? 'Not connected'
})
const networkIcon = computed(() => {
  if (!host.value.network?.kind) return 'lucide-wifi-off'
  return host.value.network.kind === 'wifi' ? 'lucide-wifi' : 'lucide-ethernet-port'
})

function openPane(pane: string) {
  closePanel()
  os.openSettings(pane)
}
function openPilot() {
  closePanel()
  os.openApp('box-pilot')
}
</script>

<template>
  <MenuPanel label="Control Centre">
    <div class="grid grid-cols-2 gap-2">
      <button
        v-for="toggle in toggles"
        :key="toggle.label"
        type="button"
        :aria-pressed="toggle.on"
        class="flex h-11 cursor-pointer items-center gap-2.5 rounded-5 px-3 text-left text-sm"
        :class="toggle.on ? 'bg-surface-gray-10 text-ink-base' : 'bg-surface-gray-2 text-ink-gray-8 hover:bg-surface-gray-3'"
        @click="toggle.flip"
      >
        <span :class="toggle.icon" class="size-4 flex-shrink-0" aria-hidden="true"></span>{{ toggle.label }}
      </button>
    </div>

    <div v-if="host.volume" class="mt-3 flex items-center gap-3 px-1">
      <button type="button" class="grid size-6 cursor-pointer place-items-center" :aria-label="host.volume.muted ? 'Unmute' : 'Mute'"
        @click="setVolume({ ...host.volume, muted: !host.volume.muted })">
        <span :class="host.volume.muted ? 'lucide-volume-x' : 'lucide-volume-2'" class="size-4 text-ink-gray-7" aria-hidden="true"></span>
      </button>
      <Slider class="flex-1" aria-label="Volume" :max="100" :modelValue="[host.volume.level]"
        @value-commit="setVolume({ level: $event[0], muted: false })" />
      <span class="w-8 text-right text-xs tabular-nums text-ink-gray-5">{{ host.volume.level }}%</span>
    </div>

    <button v-if="host.network" type="button" class="mt-2 flex h-10 w-full cursor-pointer items-center gap-2.5 rounded-5 px-2 text-sm hover:bg-surface-gray-2" @click="openPane('Network')">
      <span :class="networkIcon" class="size-4 text-ink-gray-6" aria-hidden="true"></span>
      <span class="min-w-0 flex-1 truncate text-left">{{ networkText }}</span>
      <span class="lucide-chevron-right size-4 text-ink-gray-5" aria-hidden="true"></span>
    </button>

    <div v-if="usage.length" class="mt-3 space-y-3 border-t border-outline-gray-1 px-1 pt-3">
      <div v-for="row in usage" :key="row.label">
        <div class="mb-1.5 flex justify-between text-sm">
          <span class="text-ink-gray-7">{{ row.label }}</span>
          <span class="tabular-nums text-ink-gray-5">{{ row.detail }}</span>
        </div>
        <Progress :value="row.value" size="sm" />
      </div>
    </div>
    <p v-else class="mt-3 border-t border-outline-gray-1 px-1 pt-3 text-p-sm text-ink-gray-5">Pilot isn't answering, so the box's load can't be shown.</p>

    <div v-if="updateText" class="mt-3 flex items-center gap-2 border-t border-outline-gray-1 pl-1 pt-3">
      <span class="min-w-0 flex-1 truncate text-sm text-ink-gray-7">{{ updateText }}</span>
      <Button label="Open Pilot" @click="openPilot" />
    </div>
  </MenuPanel>
</template>
