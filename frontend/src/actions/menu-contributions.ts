// The OS's own menu bar as first-party `frappe` contributions — every one of the seven menus is
// data (a Command placed by an Action into a `menubar:<menu>` Region), not a literal array
// (ADR-0001 dogfooding; MenuBar.vue was the standing violation). The run Handlers register through
// the OPEN RUN_HANDLERS map (contributions.ts) exactly as an app's would; the resolver competes
// this data with the folded app contributions, so an app customizes any menu the way it already
// customizes File. Every item is BACKED — the `noop` stubs (the Edit menu, the Help-as-palette
// placeholder) were deleted, not parked on a do-nothing ref (ADR-0039 rule 1). An empty menu earns
// no title (MenuBar.vue), so the deleted verbs simply return when a real context contributes them.
import { surfaceAppId, windowRole, isFinderWindow } from '@/surface'
import { logout } from '@/data/session'
import { ICON } from '@/config/icons'
import { registerRunHandlers } from './contributions'
import {
  SYSTEM_REGION, APP_REGION, VIEW_REGION, WINDOW_REGION, HELP_REGION,
} from './regions'
import type { Action, Command, Invocation } from './types'
import type { OsStore } from '@/types'
import type { Direction } from '@/desktop/tiling'
import { saveFrontForm } from '@/desktop/form-save'

// The System menu's Theme submenu label — one shared string so the Actions that nest under it and
// the selected-overlay that checkmarks the live option can never drift apart (like POSITION_SUBMENU).
export const THEME_SUBMENU = 'Theme'
export const TILE_SUBMENU = 'Tile'

// The Theme option command per appearance value — the data half of the radio, shared by the
// placements below and the appearance seam (@/appearance) that both SETS the theme (its run
// Handlers) and reads the live value to checkmark the matching option. Kept here, frappe-ui-free,
// so this unit-tested module stays pure; the frappe-ui useTheme wiring lives in the seam (boot-only).
export const THEME_COMMAND: Record<string, string> = {
  light: 'frappe.system.theme-light',
  dark: 'frappe.system.theme-dark',
  system: 'frappe.system.theme-system',
}

// ── run Handlers (the imperative half; the OS seeds them through the same open seam as an app) ──
// Each is a RunHandler — it takes the Invocation (ADR-0037) and reaches the store through its `os`
// escape hatch, the documented territory for OS chrome verbs (these act on windows/split/session).

const activeWindow = (os: OsStore) => os.state.windows.find((w) => w.id === os.state.activeId)
const activeAppId = (os: OsStore): string | null => {
  const win = activeWindow(os)
  return win ? surfaceAppId(win.surface) : null
}

// Is the front-most context the Finder shell — the Finder window, or the bare desktop (which IS the
// Finder)? Its app-menu / Window verbs act on the Finder, never on the host framework app.
const frontIsFinder = (os: OsStore): boolean => {
  const win = activeWindow(os)
  return !win || isFinderWindow(win)
}

// The Finder shell (the Finder window or the bare desktop) opens a Finder window — never the frappe
// hub. Otherwise mint a FRESH window (even when the app already has one open) so "New window" stacks
// the way the label promises — openApp would just re-focus the existing one.
function newWindow({ os }: Invocation): void {
  if (frontIsFinder(os)) { os.openFinder(); return }
  os.newAppWindow(activeAppId(os) ?? 'frappe')
}

function closeActiveWindow({ os }: Invocation): void {
  if (os.state.activeId) os.requestCloseWin(os.state.activeId)
}

function minimizeActive({ os }: Invocation): void {
  if (os.state.activeId) os.minimizeWin(os.state.activeId)
}

function zoomActive({ os }: Invocation): void {
  if (os.state.activeId) os.toggleZoom(os.state.activeId)
}

function openActiveAppSettings({ os }: Invocation): void {
  // The Finder's preferences are the desktop-wide Settings (wallpaper/dock/general); it has no
  // app-scoped settings pane of its own yet (deferred-hardcoded: 07-finder-settings-pane).
  if (frontIsFinder(os)) { os.openSettings(); return }
  const appId = activeAppId(os)
  if (appId) os.openAppSettings(appId)
}

// Quit the front-most subject. A system window (the Finder, the per-user Settings) closes just
// itself — it owns no fleet of app windows to drop. No-op on a bare desktop (nothing to quit).
function quitActiveApp({ os }: Invocation): void {
  const win = activeWindow(os)
  if (!win) return
  if (windowRole(win.id) !== 'app') { os.requestCloseWin(win.id); return }
  os.quitApp(surfaceAppId(win.surface))
}

function hideActiveApp({ os }: Invocation): void {
  const win = activeWindow(os)
  if (!win) return
  if (windowRole(win.id) === 'system') os.minimizeWin(win.id)
  else os.hideApp(surfaceAppId(win.surface))
}

// Show the front app's dashboard — only for an app window that actually has one (the eligibility
// `when` already gates on the app role; the dashboard check stays here as the app-data guard).
function showDashboard({ os }: Invocation): void {
  const win = activeWindow(os)
  if (!win || windowRole(win.id) !== 'app') return
  if (os.DATA.APP[surfaceAppId(win.surface)]?.hasDashboard) os.goHome(win.id)
}

function showAsList({ os }: Invocation): void {
  const win = activeWindow(os)
  if (!win || windowRole(win.id) !== 'app') return
  const doctype = os.defaultWorkspaceDoctypes(surfaceAppId(win.surface))[0]
  if (doctype) os.openList(win.id, doctype)
}

function tileActive(os: OsStore, direction: Direction): void {
  if (!os.state.activeId) return
  os.exitSplit()
  os.tileStep(os.state.activeId, direction)
}

// To the desktop after this one, made if there is none, and follow the window there.
function moveActiveToNextSpace(os: OsStore): void {
  const id = os.state.activeId
  if (!id) return
  os.moveToSpace(id, os.state.space + 1)
  os.activateWin(id)
}

// The OS's own menu run Handlers, keyed by the refs the Commands below cite. Every ref does
// something real — there is no shared `noop` (ADR-0039 rule 1): registering a ref asserts behavior,
// and an empty function would launder invoke's loud-throw guarantee into a silent do-nothing. About
// opens its dialog; Frappe help opens the docs (it no longer just re-opens the palette).
registerRunHandlers({
  'open-palette': ({ os }) => os.openPalette(),
  'open-settings': ({ os }) => os.openSettings(),
  'open-wallpaper': ({ os }) => os.openSettings('Wallpaper'),
  'open-about': ({ os }) => os.openAbout(),
  'help-frappe': () => window.open('https://docs.frappe.io', '_blank', 'noopener,noreferrer'),
  logout: () => logout(),
  'new-window': newWindow,
  'close-active-window': closeActiveWindow,
  'app-settings': openActiveAppSettings,
  'minimize-active': minimizeActive,
  'zoom-active': zoomActive,
  'quit-active-app': quitActiveApp,
  'hide-active-app': hideActiveApp,
  'show-dashboard': showDashboard,
  'show-as-list': showAsList,
  'toggle-fullscreen': ({ os }) => os.toggleFullscreen(),
  'enter-split': ({ os }) => os.enterSplit(),
  'exit-split': ({ os }) => os.exitSplit(),
  'tile-left': ({ os }) => tileActive(os, 'left'),
  'tile-right': ({ os }) => tileActive(os, 'right'),
  'tile-up': ({ os }) => tileActive(os, 'up'),
  'tile-down': ({ os }) => tileActive(os, 'down'),
  'toggle-overview': ({ os }) => os.toggleOverview(),
  'next-desktop': ({ os }) => os.goToSpace(os.state.space + 1),
  'previous-desktop': ({ os }) => os.goToSpace(os.state.space - 1),
  'move-to-next-desktop': ({ os }) => moveActiveToNextSpace(os),
  'save-form': () => saveFrontForm(),
  'open-shortcuts': ({ os }) => { os.state.shortcutsOpen = true },
})

// ── the declarative half: one Command per verb, one Action placing it into its menu Region ──

// A `run` Command; the OS's are all runs (a menu item fires behavior, it doesn't navigate a Surface).
// An optional `shortcut` (ADR-0037) rides the verb, so its key works wherever it is placed — and, for
// a keyboard-only verb (the palette), even with no placement at all.
const run = (id: string, title: string, ref: string, shortcut?: string): Command =>
  ({ id, sourceApp: 'frappe', title, handler: { kind: 'run', ref }, ...(shortcut ? { shortcut } : {}) })
// A window verb's key works while typing in a form too: it types nothing.
const runAlways = (id: string, title: string, ref: string, shortcut: string): Command =>
  ({ ...run(id, title, ref, shortcut), allowInInput: true })

// A `run` Command that also carries a leading icon — the icon-bearing submenu items (Theme options).
const runIcon = (id: string, title: string, ref: string, icon: string): Command =>
  ({ id, sourceApp: 'frappe', title, handler: { kind: 'run', ref }, icon })

export const MENUBAR_COMMANDS: Command[] = [
  // The command palette is keyboard-only (⌘K): a Command with a shortcut and NO Action placement —
  // reached by the Spotlight button, never a dropdown item (ADR-0039). Its shortcut still fires
  // because a placement-less verb is globally eligible (shortcuts.ts).
  runAlways('frappe.palette.open', 'Command palette', 'open-palette', 'mod+k'),
  // Keyboard-only as well: the form has its own Save button.
  runAlways('frappe.form.save', 'Save the form', 'save-form', 'mod+s'),
  // system (the Frappe-logo menu): workspace + session verbs, plus whole-OS full screen — an
  // OS-wide toggle belongs in the OS menu, not the per-surface View menu (ADR-0039 rule 3). The
  // fullscreen pair is a live-state toggle (see suppressedToggleCommands).
  run('frappe.system.about', 'About this workspace', 'open-about'),
  runAlways('frappe.system.settings', 'Settings…', 'open-settings', 'mod+,'),
  run('frappe.system.wallpaper', 'Change wallpaper…', 'open-wallpaper'),
  run('frappe.system.enter-fullscreen', 'Enter full screen', 'toggle-fullscreen'),
  run('frappe.system.exit-fullscreen', 'Exit full screen', 'toggle-fullscreen'),
  // The Theme submenu (radio): three appearance options, the active one checkmarked
  // (selectedThemeCommands). The flyout, the `>` chevron, the leading icons and the checkmark are all
  // the OSDropdown's native submenu/selected/icon rendering — the same the dock's position menu uses.
  runIcon('frappe.system.theme-light', 'Light Mode', 'set-theme-light', ICON.sun),
  runIcon('frappe.system.theme-dark', 'Dark Mode', 'set-theme-dark', ICON.moon),
  runIcon('frappe.system.theme-system', 'System Default', 'set-theme-system', ICON.monitor),
  runAlways('frappe.system.logout', 'Lock Screen', 'logout', 'mod+shift+l'),
  run('frappe.system.sleep', 'Sleep', 'power-sleep'),
  run('frappe.system.restart', 'Restart…', 'power-restart'),
  run('frappe.system.shutdown', 'Shut Down…', 'power-shutdown'),
  // app (the front app's own menu; `{app}` interpolates to its name at render time)
  run('frappe.app.settings', '{app} settings…', 'app-settings'),
  run('frappe.app.hide', 'Hide {app}', 'hide-active-app'),
  runAlways('frappe.app.quit', 'Quit {app}', 'quit-active-app', 'alt+q'),
  // The OS owns NO File menu — File is a middle menu apps earn (ADR-0039 rule 2). The palette is
  // reached through the Spotlight ⌘K button, and the pin verbs live in Window (placement-verbs.ts).
  // view — per-surface verbs only (full screen moved to System, ADR-0039 rule 3)
  run('frappe.view.dashboard', 'Show dashboard', 'show-dashboard'),
  run('frappe.view.list', 'Show as list', 'show-as-list'),
  // window — window management, including New/Close (moved out of File: they are window verbs, not
  // file verbs). enter/exit-split is a live-state toggle handled by the split state, not a pair here.
  run('frappe.window.new', 'New window', 'new-window', 'mod+n'),
  runAlways('frappe.window.close', 'Close window', 'close-active-window', 'alt+w'),
  runAlways('frappe.window.minimize', 'Minimize', 'minimize-active', 'alt+m'),
  run('frappe.window.zoom', 'Zoom', 'zoom-active'),
  run('frappe.window.enter-split', 'Enter split view', 'enter-split'),
  run('frappe.window.exit-split', 'Exit split view', 'exit-split'),
  runAlways('frappe.window.tile-left', 'Left', 'tile-left', 'mod+alt+arrowleft'),
  runAlways('frappe.window.tile-right', 'Right', 'tile-right', 'mod+alt+arrowright'),
  runAlways('frappe.window.tile-up', 'Up', 'tile-up', 'mod+alt+arrowup'),
  runAlways('frappe.window.tile-down', 'Down', 'tile-down', 'mod+alt+arrowdown'),
  runAlways('frappe.window.overview', 'Show all windows', 'toggle-overview', 'f3'),
  runAlways('frappe.window.next-desktop', 'Next desktop', 'next-desktop', 'alt+shift+arrowright'),
  runAlways('frappe.window.previous-desktop', 'Previous desktop', 'previous-desktop', 'alt+shift+arrowleft'),
  run('frappe.window.move-to-desktop', 'Move to next desktop', 'move-to-next-desktop'),
  // help — a real destination (the Frappe docs), not a palette placeholder
  run('frappe.help.frappe', 'Frappe help', 'help-frappe'),
  runAlways('frappe.help.shortcuts', 'Keyboard shortcuts', 'open-shortcuts', 'mod+/'),
]

// Placement of each Command into its menu Region. `group` is the divider section the renderer
// draws; `order` is the ascending within-region position. The fullscreen pair shares one order —
// only one ever renders (the dead half is dropped by live state), so they never collide. Full
// screen is marked `os` scope: it names the whole machine, so the projector's scope-honesty check
// (menubar.ts) keeps it out of app/surface-connoting menus.
const APP_WINDOW = { windowRole: 'app' } as const
const OS_SCOPE = { tier: 'os' } as const
const place = (command: string, region: string, group: string, order: number, over: Partial<Action> = {}): Action =>
  ({ command, region, sourceApp: 'frappe', group, order, ...over })

export const MENUBAR_ACTIONS: Action[] = [
  place('frappe.system.about', SYSTEM_REGION, 'a', 0),
  place('frappe.system.settings', SYSTEM_REGION, 'b', 1),
  place('frappe.system.wallpaper', SYSTEM_REGION, 'b', 2),
  place('frappe.system.enter-fullscreen', SYSTEM_REGION, 'c', 3, { scope: OS_SCOPE }),
  place('frappe.system.exit-fullscreen', SYSTEM_REGION, 'c', 3, { scope: OS_SCOPE }),
  // Theme + session share group 'e' (one divider above the pair, no divider between — matching the
  // reference). The three Theme options nest under one submenu, above Log out; Log out ends the session.
  place('frappe.system.theme-light', SYSTEM_REGION, 'e', 5, { submenu: THEME_SUBMENU }),
  place('frappe.system.theme-dark', SYSTEM_REGION, 'e', 6, { submenu: THEME_SUBMENU }),
  place('frappe.system.theme-system', SYSTEM_REGION, 'e', 7, { submenu: THEME_SUBMENU }),
  place('frappe.system.logout', SYSTEM_REGION, 'e', 8),
  place('frappe.system.sleep', SYSTEM_REGION, 'f', 9),
  place('frappe.system.restart', SYSTEM_REGION, 'f', 10),
  place('frappe.system.shutdown', SYSTEM_REGION, 'f', 11),
  place('frappe.app.settings', APP_REGION, 'a', 0),
  place('frappe.app.hide', APP_REGION, 'a', 1),
  place('frappe.app.quit', APP_REGION, 'b', 2),
  place('frappe.view.dashboard', VIEW_REGION, 'a', 0, { when: APP_WINDOW }),
  place('frappe.view.list', VIEW_REGION, 'a', 1, { when: APP_WINDOW }),
  // Window groups: a (new/close) · b (minimize/zoom) · c (the pin verbs — placement-verbs.ts) ·
  // d (split). The pin verbs slot between Zoom and split, so split moves to group 'd'.
  place('frappe.window.new', WINDOW_REGION, 'a', 0),
  place('frappe.window.close', WINDOW_REGION, 'a', 1),
  place('frappe.window.minimize', WINDOW_REGION, 'b', 2),
  place('frappe.window.zoom', WINDOW_REGION, 'b', 3),
  place('frappe.window.enter-split', WINDOW_REGION, 'd', 6),
  place('frappe.window.exit-split', WINDOW_REGION, 'd', 7),
  place('frappe.window.tile-left', WINDOW_REGION, 'b', 4, { submenu: TILE_SUBMENU }),
  place('frappe.window.tile-right', WINDOW_REGION, 'b', 5, { submenu: TILE_SUBMENU }),
  place('frappe.window.tile-up', WINDOW_REGION, 'b', 6, { submenu: TILE_SUBMENU }),
  place('frappe.window.tile-down', WINDOW_REGION, 'b', 7, { submenu: TILE_SUBMENU }),
  place('frappe.window.overview', WINDOW_REGION, 'e', 8),
  place('frappe.window.previous-desktop', WINDOW_REGION, 'e', 9),
  place('frappe.window.next-desktop', WINDOW_REGION, 'e', 10),
  place('frappe.window.move-to-desktop', WINDOW_REGION, 'e', 11),
  place('frappe.help.shortcuts', HELP_REGION, 'a', 0),
  place('frappe.help.frappe', HELP_REGION, 'a', 1),
]

// The fullscreen menu item is a single toggle whose label flips with live OS state — modeled as a
// command PAIR (enter/exit) with the dead half suppressed at render, the same shape the File menu's
// Add/Remove placement verbs use (suppressedPlacementCommands). Exactly one of the pair survives, so
// the System menu shows one correctly-labelled item without any literal `os.isFullscreen ? …` in
// the component.
export function suppressedToggleCommands(os: OsStore): Set<string> {
  return new Set([
    os.isFullscreen.value ? 'frappe.system.enter-fullscreen' : 'frappe.system.exit-fullscreen',
  ])
}

// The power verbs show only on a machine Box GUI may turn off.
const POWER_COMMANDS = ['frappe.system.sleep', 'frappe.system.restart', 'frappe.system.shutdown']
export const suppressedPowerCommands = (os: OsStore): Set<string> => new Set(os.state.canPower ? [] : POWER_COMMANDS)

// Window verbs that could do nothing now: split needs two windows on screen, and a desktop verb needs a
// desktop to go to or a window to move.
export function suppressedWindowCommands(os: OsStore): Set<string> {
  const dead = new Set<string>()
  if (!os.state.split) dead.add('frappe.window.exit-split')
  if (os.state.split || os.shownWindows().length < 2) dead.add('frappe.window.enter-split')
  if (os.state.space === 0) dead.add('frappe.window.previous-desktop')
  if (os.state.space === os.state.spaces - 1) dead.add('frappe.window.next-desktop')
  if (!os.state.activeId) ['move-to-desktop', 'minimize', 'zoom', 'close', 'tile-left', 'tile-right', 'tile-up', 'tile-down'].forEach((verb) => dead.add(`frappe.window.${verb}`))
  return dead
}
