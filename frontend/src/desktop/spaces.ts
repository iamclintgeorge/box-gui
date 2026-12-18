// Virtual desktops. Every window is on one of them (`geo[id].space`), and only the current one shows.
// Focusing a window, from the dock or the app switcher say, goes to the desktop it is on.
import { watch } from 'vue'
import { geoMap, setGeo } from './geometry'
import { state } from './state'

export const MAX_SPACES = 6

export const spaceOf = (id: string): number => Math.min(state.geo[id]?.space ?? 0, state.spaces - 1)
// On screen now: not minimized, and on the current desktop.
export const isShown = (id: string): boolean => !geoMap.value[id]?.min && spaceOf(id) === state.space
export const shownWindows = () => state.windows.filter((w) => isShown(w.id))
// The front one of the windows on screen.
export function topShown(except?: string): string | null {
  const z = (id: string) => geoMap.value[id]?.z ?? 0
  const ids = shownWindows().map((w) => w.id).filter((id) => id !== except)
  return ids.sort((a, b) => z(b) - z(a))[0] ?? null
}

export function goToSpace(index: number): void {
  if (index < 0 || index >= state.spaces || index === state.space) return
  state.split = null
  state.space = index
  state.activeId = topShown()
}

export function addSpace(): void {
  if (state.spaces < MAX_SPACES) state.spaces += 1
}

// Remove a desktop; its windows move to the one before it.
export function removeSpace(index: number): void {
  if (state.spaces < 2) return
  for (const w of state.windows) {
    const at = spaceOf(w.id)
    if (at >= index && at > 0) setGeo(w.id, { space: at - 1 })
  }
  state.spaces -= 1
  if (state.space >= index && state.space > 0) state.space -= 1
  state.activeId = topShown()
}

export function moveToSpace(id: string, index: number): void {
  if (index < 0 || index >= MAX_SPACES) return
  while (state.spaces <= index) addSpace()
  if (state.split?.includes(id)) state.split = null
  setGeo(id, { space: index })
  if (state.activeId === id) state.activeId = topShown()
}

watch(() => state.activeId, (id) => {
  if (!id || spaceOf(id) === state.space) return
  state.split = null
  state.space = spaceOf(id)
}, { flush: 'sync' })
