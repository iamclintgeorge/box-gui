// The Finder's tile selection. It mirrors the desktop's (desktop/icon-selection.ts) but is its own
// slice: a Finder tile is NOT a Placement, so it can't ride `iconSelection` (keyed by placementKey);
// it is keyed by the FinderItem key. A plain click replaces the selection, a modified click toggles
// one tile, a marquee sets many, and an empty-space press or a Location change clears it. A module
// singleton, because the Finder is a singleton system window.
import { reactive } from 'vue'

const state = reactive<{ keys: string[] }>({ keys: [] })

// A plain click REPLACES the selection; an additive one (Cmd/Ctrl or Shift) toggles this tile.
export function selectFinderTile(key: string, opts: { additive?: boolean } = {}): void {
  if (!opts.additive) state.keys = [key]
  else if (isFinderTileSelected(key)) state.keys = state.keys.filter((k) => k !== key)
  else state.keys = [...state.keys, key]
}

export function setFinderSelection(keys: string[]): void {
  state.keys = keys
}

export function clearFinderSelection(): void {
  state.keys = []
}

export function isFinderTileSelected(key: string): boolean {
  return state.keys.includes(key)
}

// What Enter, a drag and the right-click menu act on.
export function selectedFinderTiles(): string[] {
  return state.keys
}
