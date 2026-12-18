// After a window fills half the screen, the other half offers the remaining windows (Windows 11's Snap
// Assist), so putting two side by side takes one drag and one click.
import { geoMap, onSnapped, tileWindow, untileWindow } from './geometry'
import { shownWindows } from './spaces'
import { state } from './state'
import { isHalf, nextTile, otherHalf, type Direction, type Tile } from './tiling'
import { activateWin, minimizeWin } from './windows'

export function offerOtherHalf(id: string, tile: Tile | 'top' | 'max'): void {
  const others = shownWindows().map((w) => w.id).filter((other) => other !== id)
  const free = tile !== 'top' && tile !== 'max' && isHalf(tile) ? otherHalf(tile) : null
  const isTaken = !!free && others.some((other) => geoMap.value[other].tile?.includes(free))
  state.snapAssist = free && others.length && !isTaken ? { tile: free, beside: id } : null
}
onSnapped(offerOtherHalf)

export const dismissSnapAssist = (): void => { state.snapAssist = null }
export function chooseForHalf(id: string): void {
  const tile = state.snapAssist?.tile
  state.snapAssist = null
  if (!tile) return
  tileWindow(id, tile)
  activateWin(id)
}

// Move the front window one step with the arrow keys: to a half, then a quarter, or back.
export function tileStep(id: string, direction: Direction): void {
  const g = geoMap.value[id]
  if (!g) return
  const step = nextTile(g.max ? 'max' : (g.tile ?? null), direction)
  if (step === 'minimize') return minimizeWin(id)
  if (step === 'restore') return untileWindow(id)
  if (step === 'max') state.geo[id] = { ...state.geo[id], max: true }
  else tileWindow(id, step)
  offerOtherHalf(id, step)
}
