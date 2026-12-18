<script setup lang="ts">
// One app's settings window: its icon and where it is pinned (General), and the site's users
// (Members). It shows only what the desktop can really change; the app's own settings live in the app.
import { computed, watch } from 'vue'
import { Avatar, Button, SidebarItem, Switch } from 'frappe-ui'
import { useOS } from '@/desktop'
import { surfacePane, APP_SETTINGS_PANES } from '@/surface'
import { isPinned, pinToDesktop, pinToDock, unpinRef } from '@/actions/placement-verbs'
import { iconDialogApp } from '@/box/app-icon'
import AppIconTile from '@/components/AppIconTile.vue'
import SettingsRow from './SettingsRow.vue'
// OsWindow feeds defineProps, so import it from the concrete module (the @/types barrel's
// `export *` breaks @vue/compiler-sfc's macro resolver — see DoctypeView.vue).
import type { OsWindow, BuiltinSurface } from '@/surface/types'
import type { PlacementRegion } from '@/placements/types'

const props = defineProps<{ win: OsWindow }>()
const os = useOS()
const ICON = os.DATA.ICON

const paneIcon: Record<string, string> = { General: ICON.cog, Members: ICON.users }
const pane = computed(() => surfacePane(props.win.surface))
const appId = computed(() => (props.win.surface as BuiltinSurface).appId!)
const app = computed(() => os.DATA.APP[appId.value])

const pinned = (region: PlacementRegion) => isPinned(region, { app: appId.value })
function setPinned(region: PlacementRegion, on: boolean) {
  const ref = { app: appId.value }
  if (!on) unpinRef(region, ref)
  else if (region === 'dock') pinToDock(ref)
  else pinToDesktop(ref, os.desktopRef.h)
}

// The live site users, loaded when the pane is opened.
const members = computed(() =>
  (os.listFor('User').data || []).map((u) => ({ name: u.full_name || u.name, email: u.email || u.name, image: u.user_image, role: u.role_profile || 'Member' })),
)
watch(pane, (p) => { if (p === 'Members') os.loadList('User') }, { immediate: true })
</script>

<template>
  <div class="flex min-h-0 flex-1">
    <div class="flex w-[182px] flex-shrink-0 flex-col gap-1 overflow-auto border-r border-outline-gray-1 bg-surface-sidebar p-2">
      <SidebarItem
        v-for="name in APP_SETTINGS_PANES"
        :key="name"
        class="shrink-0"
        :label="name"
        :icon="paneIcon[name]"
        :active="pane === name"
        :onClick="() => os.setAppSettingsPane(win.id, name)"
      />
    </div>
    <div class="min-w-0 flex-1 overflow-auto px-[22px] py-3">
      <div v-if="pane === 'General'" class="divide-y divide-outline-gray-1">
        <SettingsRow label="Icon" description="Shown in the dock, on the desktop and on the app's windows">
          <AppIconTile :size="32" radius="rounded-[8px]" glyph="size-[16px]" :logo="app.logo" :label="app.name" />
          <Button label="Change…" @click="iconDialogApp = appId" />
        </SettingsRow>
        <SettingsRow label="Show in the dock">
          <Switch :modelValue="pinned('dock')" @update:modelValue="setPinned('dock', $event)" />
        </SettingsRow>
        <SettingsRow label="Show on the desktop">
          <Switch :modelValue="pinned('desktop')" @update:modelValue="setPinned('desktop', $event)" />
        </SettingsRow>
      </div>
      <div v-else class="divide-y divide-outline-gray-1">
        <div v-for="m in members" :key="m.email" class="flex items-center gap-2.5 py-2.5">
          <Avatar :image="m.image" :label="m.name" size="lg" />
          <div class="flex min-w-0 flex-1 flex-col gap-1">
            <span class="truncate text-sm text-ink-gray-8">{{ m.name }}</span>
            <span class="truncate text-xs text-ink-gray-5">{{ m.email }}</span>
          </div>
          <span class="text-sm text-ink-gray-5">{{ m.role }}</span>
        </div>
        <p v-if="!members.length" class="py-8 text-center text-p-sm text-ink-gray-5">No users to show.</p>
      </div>
    </div>
  </div>
</template>
