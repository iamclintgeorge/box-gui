// A dock tile's right-click menu: its open windows, then what the icon itself offers, then the running
// app's own verbs. An app that is only there because it runs can be kept.
import { pinToDock } from '@/actions/placement-verbs'
import { tileMenuOptions } from '@/placements/tile-menu'
import { isAppRef } from '@/surface'
import type { OsStore, ResolvedPlacement } from '@/types'
import type { ContextMenuOption } from '@/components/OSContextMenu.vue'

export interface DockTile {
  appId: string
  pin?: ResolvedPlacement
  windows: { id: string; title?: string; active: boolean }[]
}

const DIVIDER: ContextMenuOption = { separator: true }

export function dockTileOptions(tile: DockTile, os: OsStore): ContextMenuOption[] {
  // A pinned list or record shares its app's windows, so only the app's own tile speaks for the app.
  const isApp = !tile.pin || isAppRef(tile.pin.ref)
  const windows = isApp ? tile.windows : []
  const sections = [
    windows.map((win) => ({ label: win.title || 'Window', icon: 'lucide-app-window', selected: win.active, onClick: () => os.activateWin(win.id) })),
    tile.pin ? tileMenuOptions(tile.pin) : [{ label: 'Keep in Dock', icon: 'lucide-pin', onClick: () => pinToDock({ app: tile.appId }) }],
    windows.length ? runningOptions(tile.appId, os) : [],
  ]
  return sections.filter((section) => section.length).flatMap((section, i) => (i ? [DIVIDER, ...section] : section))
}

function runningOptions(appId: string, os: OsStore): ContextMenuOption[] {
  return [
    { label: 'New Window', icon: 'lucide-plus', onClick: () => void os.newAppWindow(appId) },
    { label: 'Hide', icon: 'lucide-eye-off', onClick: () => os.hideApp(appId) },
    { label: 'Quit', icon: 'lucide-x', onClick: () => os.quitApp(appId) },
  ]
}
