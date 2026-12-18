<script setup lang="ts">
// The Finder (ADR-0024) — the OS's cross-app navigator and the principal drag-source for Placements.
// A singleton `system`-role window (OSWindow supplies the chrome/title bar), mirroring System
// Settings: respawned-from-URL, never persisted, deep-linkable. A macOS-style two-pane sheet: a left
// Locations rail picks the Location, the right body renders its draggable tiles. The active Location
// rides the window's surface params so a deep-link / dock launcher can open straight to it.
//
// Each tile is a surface reference (ADR-0021); launching opens it and dragging it out onto the desktop
// creates a Placement via the one User-layer write path. Only Files differs: it browses the site's
// File records (FinderFiles.vue).
//
// The Locations rail rows are frappe-ui SidebarItem (like the app window's AppSidebar), so the
// OS's two navigator rails read as one system rather than each hand-rolling its own row styling.
import { computed, watch } from 'vue'
import { SidebarItem } from 'frappe-ui'
import { useOS } from '@/desktop'
import { LOCATIONS, type Location } from './locations'
import { clearFinderSelection } from './selection'
import { clearFinderQuery } from './search'
import FinderBody from './FinderBody.vue'
import FinderFiles from './FinderFiles.vue'
// OsWindow feeds defineProps, so import it from the concrete module (the @/types barrel's
// `export *` breaks @vue/compiler-sfc's macro resolver — see Settings.vue).
import type { OsWindow } from '@/surface/types'

const props = defineProps<{ win: OsWindow }>()
const os = useOS()
const ICON = os.DATA.ICON

const locationIcon: Record<Location, string> = {
  Applications: ICON.grid,
  Workspaces: 'lucide-layers',
  Doctypes: ICON.table,
  Files: 'lucide-folder',
  Recents: 'lucide-clock',
  Favorites: 'lucide-star',
}
const location = computed<Location>(() =>
  (((props.win.surface as { params?: { location?: string } }).params?.location) as Location) || 'Applications')

// Switching Location drops the selection and the search: each opens on a clean, unfiltered view.
watch(location, () => {
  clearFinderSelection()
  clearFinderQuery()
})
</script>

<template>
  <div class="flex min-h-0 flex-1">
    <!-- Locations rail — rows are frappe-ui SidebarItem, so they match the app window's AppSidebar -->
    <div class="flex w-[182px] flex-shrink-0 flex-col gap-1 overflow-auto border-r border-outline-gray-1 bg-surface-sidebar p-2">
      <div class="mb-1 px-2 text-[11px] font-semibold tracking-[0.02em] text-ink-gray-5">Locations</div>
      <SidebarItem
        v-for="loc in LOCATIONS"
        :key="loc"
        class="shrink-0"
        :label="loc"
        :icon="locationIcon[loc]"
        :active="location === loc"
        :onClick="() => os.setFinderLocation(loc)"
      />
    </div>
    <!-- body -->
    <FinderFiles v-if="location === 'Files'" />
    <FinderBody v-else :location="location" />
  </div>
</template>
