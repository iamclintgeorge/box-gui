<script setup lang="ts">
// Settings — the per-user, desktop-wide preferences window (a singleton system pane, OSWindow's
// 'system' role supplies the chrome/title bar). A macOS-style two-pane sheet: a left nav rail
// picks the pane, the right body renders it. The active pane rides the singleton window's surface
// params so a deep-link / dock "Dock Settings…" can open straight to it. The nav rows are frappe-ui
// SidebarItem (like AppSidebar), so Settings, the Finder rail, and the app window's sidebar all
// share one row treatment.
import { computed, onMounted } from 'vue'
import { SidebarItem } from 'frappe-ui'
import { useOS } from '@/desktop'
import { loadSystem, system } from '@/box/system'
import { SETTINGS_PANES } from '@/surface'
import type { SettingsPane } from '@/surface/panes'
import AccountSection from './AccountSection.vue'
import AppearanceSection from './AppearanceSection.vue'
import DockSection from './DockSection.vue'
import GeneralSection from './GeneralSection.vue'
import WallpaperPicker from './WallpaperPicker.vue'
import DisplaySettings from '@/box/DisplaySettings.vue'
import NetworkSettings from '@/box/NetworkSettings.vue'
import SiteSettings from '@/box/SiteSettings.vue'
import SoundSettings from '@/box/SoundSettings.vue'
import UpdateSettings from '@/box/UpdateSettings.vue'
// OsWindow feeds defineProps, so import it from the concrete module (the @/types barrel's
// `export *` breaks @vue/compiler-sfc's macro resolver — see DoctypeView.vue).
import type { OsWindow } from '@/surface/types'

const props = defineProps<{ win: OsWindow }>()
const os = useOS()

const PANES: Record<SettingsPane, { icon: string; body: unknown; isHere?: () => boolean }> = {
  Account: { icon: 'lucide-user', body: AccountSection },
  General: { icon: 'lucide-settings', body: GeneralSection },
  Site: { icon: 'lucide-globe', body: SiteSettings },
  Appearance: { icon: 'lucide-palette', body: AppearanceSection },
  Wallpaper: { icon: 'lucide-image', body: WallpaperPicker },
  Dock: { icon: 'lucide-sliders-horizontal', body: DockSection },
  Network: { icon: 'lucide-wifi', body: NetworkSettings, isHere: () => !!system.host.network },
  Sound: { icon: 'lucide-volume-2', body: SoundSettings, isHere: () => !!system.host.volume },
  Display: { icon: 'lucide-monitor', body: DisplaySettings, isHere: () => !!system.host.display },
  Updates: { icon: 'lucide-download', body: UpdateSettings },
}
onMounted(loadSystem)
const panes = computed(() => SETTINGS_PANES.filter((name) => PANES[name].isHere?.() ?? true))
const pane = computed<SettingsPane>(() => {
  const asked = (props.win.surface as { params?: { pane?: string } }).params?.pane as SettingsPane
  return panes.value.includes(asked) ? asked : 'General'
})
</script>

<template>
  <div class="flex min-h-0 flex-1">
    <nav aria-label="Settings" class="flex w-[182px] flex-shrink-0 flex-col gap-1 overflow-auto border-r border-outline-gray-1 bg-surface-sidebar p-2">
      <SidebarItem
        v-for="name in panes"
        :key="name"
        class="shrink-0"
        :label="name"
        :icon="PANES[name].icon"
        :active="pane === name"
        :onClick="() => os.setSettingsPane(name)"
      />
    </nav>
    <div class="flex min-w-0 flex-1 flex-col overflow-auto">
      <component :is="PANES[pane].body" />
    </div>
  </div>
</template>
