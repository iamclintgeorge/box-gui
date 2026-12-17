// The window manager: which windows are open, where they are, which one is in front. Each window
// frames one app's local URL. Geometry follows macOS: windows may hang off the screen edges, but the
// title bar always stays reachable below the menu bar.
import { reactive } from 'vue'

export interface LaunchApp {
  id: string
  title: string
  url: string
  kind: string
}

export interface Geometry {
  x: number
  y: number
  w: number
  h: number
}

export interface AppWindow {
  app: LaunchApp
  geometry: Geometry
  z: number
  minimized: boolean
  maximized: boolean
  restore?: Geometry
}

export const MENU_BAR_HEIGHT = 30
export const MIN_WIDTH = 420
export const MIN_HEIGHT = 300
// How much of a window must stay on screen when it is dragged past an edge.
export const KEEP_VISIBLE = 80
const DEFAULT_SIZE = { w: 1100, h: 720 }
const EDGE_GAP = 8
const CASCADE = 28

export const state = reactive({
  windows: [] as AppWindow[],
  activeId: null as string | null,
  screen: { w: 1280, h: 800 },
  // True while a window is dragged or resized: frames stop taking the pointer, so the gesture
  // never gets lost over an app's page.
  gesture: false,
})

let topZ = 0

export function findWindow(id: string): AppWindow | undefined {
  return state.windows.find((w) => w.app.id === id)
}

// A new window's place: cascaded from the top left, sized to fit the screen.
export function initialGeometry(index: number, screen = state.screen): Geometry {
  const w = Math.min(DEFAULT_SIZE.w, screen.w - 2 * EDGE_GAP)
  const h = Math.min(DEFAULT_SIZE.h, screen.h - MENU_BAR_HEIGHT - 2 * EDGE_GAP)
  const offset = (index % 6) * CASCADE
  const x = Math.min(Math.round((screen.w - w) / 2) + offset, Math.max(screen.w - w - EDGE_GAP, EDGE_GAP))
  const y = Math.min(MENU_BAR_HEIGHT + 24 + offset, Math.max(screen.h - h - EDGE_GAP, MENU_BAR_HEIGHT))
  return { x, y, w, h }
}

// Keep the title bar reachable: at least KEEP_VISIBLE px of the window on screen sideways, the top
// edge never above the menu bar and never below the bottom of the screen.
export function keepReachable(geometry: Geometry, screen = state.screen): Geometry {
  const x = Math.min(Math.max(geometry.x, KEEP_VISIBLE - geometry.w), screen.w - KEEP_VISIBLE)
  const y = Math.min(Math.max(geometry.y, MENU_BAR_HEIGHT), screen.h - MENU_BAR_HEIGHT)
  return { ...geometry, x, y }
}

export function openApp(app: LaunchApp): void {
  const existing = findWindow(app.id)
  if (existing) {
    existing.minimized = false
    focus(app.id)
    return
  }
  state.windows.push({ app, geometry: initialGeometry(state.windows.length), z: ++topZ, minimized: false, maximized: false })
  state.activeId = app.id
}

export function focus(id: string): void {
  const win = findWindow(id)
  if (!win) return
  win.z = ++topZ
  state.activeId = id
}

export function close(id: string): void {
  state.windows = state.windows.filter((w) => w.app.id !== id)
  if (state.activeId === id) focusTopmost()
}

export function minimize(id: string): void {
  const win = findWindow(id)
  if (!win) return
  win.minimized = true
  if (state.activeId === id) focusTopmost()
}

export function toggleMaximize(id: string): void {
  const win = findWindow(id)
  if (!win) return
  if (win.maximized) {
    win.geometry = win.restore ?? initialGeometry(0)
    win.maximized = false
  } else {
    win.restore = { ...win.geometry }
    win.geometry = { x: 0, y: MENU_BAR_HEIGHT, w: state.screen.w, h: state.screen.h - MENU_BAR_HEIGHT }
    win.maximized = true
  }
  focus(id)
}

function focusTopmost(): void {
  const visible = state.windows.filter((w) => !w.minimized).sort((a, b) => b.z - a.z)
  state.activeId = visible[0]?.app.id ?? null
}

// Re-fit after the screen size changes (a monitor plugged in, a portrait display).
export function setScreen(w: number, h: number): void {
  state.screen = { w, h }
  for (const win of state.windows) {
    if (win.maximized) win.geometry = { x: 0, y: MENU_BAR_HEIGHT, w, h: h - MENU_BAR_HEIGHT }
    else win.geometry = keepReachable(shrinkToFit(win.geometry, w, h), { w, h })
  }
}

function shrinkToFit(geometry: Geometry, w: number, h: number): Geometry {
  return {
    ...geometry,
    w: Math.min(geometry.w, Math.max(w - 2 * EDGE_GAP, MIN_WIDTH)),
    h: Math.min(geometry.h, Math.max(h - MENU_BAR_HEIGHT - 2 * EDGE_GAP, MIN_HEIGHT)),
  }
}
