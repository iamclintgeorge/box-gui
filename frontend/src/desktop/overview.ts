// The overview (macOS's Mission Control): every window on the desktop, shrunk so that none covers
// another. The windows themselves are drawn smaller, so what they show stays live.
import { computed } from 'vue'
import { desktopRef, geoMap } from './geometry'
import { shownWindows } from './spaces'
import { state } from './state'
import { TOP_BOUND, type Rect } from './tiling'

export interface Shrunk extends Rect { scale: number }
const TOP = 170, SIDE = 60, BOTTOM = 50, GAP = 40

// Lay windows out in rows, left to right as they were on screen, each scaled to fit its cell.
export function shrinkToFit(windows: { id: string; rect: Rect }[], area: Rect): Record<string, Shrunk> {
  const count = windows.length
  if (!count) return {}
  const columns = Math.min(count, Math.ceil(Math.sqrt((count * area.w) / area.h / 1.5)))
  const rows = Math.ceil(count / columns)
  const cell = { w: (area.w - GAP * (columns - 1)) / columns, h: (area.h - GAP * (rows - 1)) / rows }
  const center = (r: Rect) => r.x + r.w / 2
  const ordered = [...windows].sort((a, b) => a.rect.y - b.rect.y || center(a.rect) - center(b.rect))
  const placed: Record<string, Shrunk> = {}
  for (let row = 0; row < rows; row++) {
    const inRow = ordered.slice(row * columns, (row + 1) * columns).sort((a, b) => center(a.rect) - center(b.rect))
    const left = area.x + (area.w - inRow.length * cell.w - (inRow.length - 1) * GAP) / 2
    inRow.forEach(({ id, rect }, i) => {
      const scale = Math.min(1, cell.w / rect.w, cell.h / rect.h)
      const w = rect.w * scale, h = rect.h * scale
      placed[id] = { scale, w, h, x: left + i * (cell.w + GAP) + (cell.w - w) / 2, y: area.y + row * (cell.h + GAP) + (cell.h - h) / 2 }
    })
  }
  return placed
}

// A window's rectangle as it is drawn, also when it is maximized or half of a split.
export function shownRect(id: string): Rect {
  const g = geoMap.value[id]
  const full = { x: 0, y: TOP_BOUND - 2, w: desktopRef.w, h: desktopRef.h - TOP_BOUND + 2 }
  const half = state.split?.indexOf(id) ?? -1
  if (half >= 0) return { ...full, w: full.w / 2, x: half ? full.w / 2 : 0 }
  return g.max ? full : { x: g.x, y: g.y, w: g.w, h: g.h }
}

export const overviewPlaces = computed<Record<string, Shrunk>>(() => {
  if (!state.overview) return {}
  const area = { x: SIDE, y: TOP, w: desktopRef.w - 2 * SIDE, h: desktopRef.h - TOP - BOTTOM }
  return shrinkToFit(shownWindows().map((w) => ({ id: w.id, rect: shownRect(w.id) })), area)
})

export const toggleOverview = (): void => { state.overview = !state.overview }
export const closeOverview = (): void => { state.overview = false }
