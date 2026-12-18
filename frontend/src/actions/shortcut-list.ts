// Every keyboard shortcut, grouped for the cheat-sheet.
import { TILE_SUBMENU } from './menu-contributions'
import { merged } from './project'
import { formatShortcut, isMac } from './shortcuts'
import { WINDOW_REGION } from './regions'
import type { OsStore } from '@/types'

export interface ShortcutGroup { title: string; items: { label: string; keys: string }[] }

// Gestures with no command behind them.
const alt = () => (isMac() ? '⌥' : 'Alt+')
const gestures = (): ShortcutGroup[] => [
  { title: 'Windows', items: [{ label: 'Switch window (hold)', keys: `${alt()}Tab` }] },
  {
    title: 'Desktop and Finder',
    items: [
      { label: 'Select several', keys: 'Drag' },
      { label: 'Add to the selection', keys: 'Shift+Click' },
      { label: 'Move between icons', keys: 'Arrow keys' },
      { label: 'Select all', keys: formatShortcut('mod+a') },
      { label: 'Rename', keys: 'F2' },
      { label: 'Remove from the desktop', keys: 'Delete' },
      { label: 'Undo', keys: formatShortcut('mod+z') },
      { label: 'Quick Look', keys: 'Space' },
    ],
  },
]

export function shortcutList(os: OsStore): ShortcutGroup[] {
  const { byId, actions } = merged()
  const groups = new Map<string, ShortcutGroup>()
  const groupOf = (title: string) => groups.get(title) ?? groups.set(title, { title, items: [] }).get(title)!
  const front = os.state.windows.find((w) => w.id === os.state.activeId)
  const appName = (front && os.DATA.APP[(front.surface as { appId?: string }).appId ?? '']?.name) || 'the app'
  for (const command of byId.values()) {
    if (!command.shortcut) continue
    const placed = actions.find((action) => action.command === command.id)
    const label = (placed?.submenu === TILE_SUBMENU ? `Tile: ${command.title.toLowerCase()}` : command.title).replace('{app}', appName)
    groupOf(placed?.region === WINDOW_REGION ? 'Windows' : 'General').items.push({ label, keys: formatShortcut(command.shortcut) })
  }
  for (const { title, items } of gestures()) groupOf(title).items.push(...items)
  return [...groups.values()]
}
