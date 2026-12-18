// What the menus offer, as palette rows: every verb that would show in a menu now, under its menu's name,
// and "New …" for each doctype on the desktop the user may create.
import { setPaletteCommands } from '@/desktop/palette'
import { appDoctypes, dtIcon, useRegistry } from '@/registry'
import { menuOptions, type MenuItem } from './menubar'
import { APP_REGION, HELP_REGION, SYSTEM_REGION, VIEW_REGION, WINDOW_REGION } from './regions'
import type { OsStore, PaletteItem } from '@/types'

const MENUS: [string, string][] = [
  [SYSTEM_REGION, 'System'], [APP_REGION, 'App'], [VIEW_REGION, 'View'], [WINDOW_REGION, 'Window'], [HELP_REGION, 'Help'],
]

export function initPaletteCommands(os: OsStore, canCreate: (doctype: string) => boolean): void {
  setPaletteCommands(() => [...menuItems(os), ...createItems(os, canCreate)])
}

export function menuItems(os: OsStore): PaletteItem[] {
  return MENUS.flatMap(([region, name]) => menuOptions(region, os).flatMap((group) => group.items).flatMap((item) => rows(item, name)))
}

function rows(item: MenuItem, menu: string, parent = ''): PaletteItem[] {
  if (item.submenu) return item.submenu.flatMap((child) => rows(child, menu, `${item.label}: `))
  const run = () => item.onClick?.()
  return [{ label: parent + item.label, sub: menu, icon: item.icon ?? 'lucide-command', kindLabel: 'Command', shortcut: item.shortcut, run }]
}

function createItems(os: OsStore, canCreate: (doctype: string) => boolean): PaletteItem[] {
  const doctypes = new Set(useRegistry().apps().flatMap((app) => appDoctypes(app.id)))
  return [...doctypes].filter(canCreate).map((doctype) => ({
    label: `New ${doctype}`, sub: 'Create', icon: dtIcon(doctype), kindLabel: 'Create',
    run: () => {
      os.openListGlobal(doctype)
      if (os.state.activeId) os.openNew(os.state.activeId, doctype)
    },
  }))
}
