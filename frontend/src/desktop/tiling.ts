// Where a window sits when it fills a half or a quarter of the screen: which part a drag would snap to,
// which part an arrow key moves to next, and the part's rectangle. Pure math, no window state.
export type Tile = 'left' | 'right' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'
export type Direction = 'left' | 'right' | 'up' | 'down'
export interface Rect { x: number; y: number; w: number; h: number }

// The menu bar: windows start below it.
export const TOP_BOUND = 34
const SNAP_MARGIN = 6
// How far from a corner a side edge still means that corner.
const CORNER = 130

export function tileRect(tile: Tile, desktopW: number, desktopH: number): Rect {
  const half = Math.round(desktopW / 2), height = desktopH - TOP_BOUND, upper = Math.round(height / 2)
  const isLeft = tile === 'left' || tile.endsWith('-left')
  const across = isLeft ? { x: 0, w: half } : { x: desktopW - half, w: desktopW - half }
  if (tile.startsWith('top')) return { ...across, y: TOP_BOUND, h: upper }
  if (tile.startsWith('bottom')) return { ...across, y: TOP_BOUND + upper, h: height - upper }
  return { ...across, y: TOP_BOUND, h: height }
}

// The part of the screen a drag to this edge fills, or null away from the side edges.
export function tileAt(px: number, py: number, desktopW: number, desktopH: number): Tile | null {
  const side = px <= SNAP_MARGIN ? 'left' : px >= desktopW - SNAP_MARGIN ? 'right' : null
  if (!side) return null
  if (py < TOP_BOUND + CORNER) return `top-${side}`
  if (py > desktopH - CORNER) return `bottom-${side}`
  return side
}

export type TileStep = Tile | 'max' | 'restore' | 'minimize'
const STEPS: Record<'none' | 'max' | Tile, Record<Direction, TileStep>> = {
  none: { left: 'left', right: 'right', up: 'max', down: 'minimize' },
  max: { left: 'left', right: 'right', up: 'max', down: 'restore' },
  left: { left: 'left', right: 'restore', up: 'top-left', down: 'bottom-left' },
  right: { left: 'restore', right: 'right', up: 'top-right', down: 'bottom-right' },
  'top-left': { left: 'top-left', right: 'top-right', up: 'max', down: 'left' },
  'top-right': { left: 'top-left', right: 'top-right', up: 'max', down: 'right' },
  'bottom-left': { left: 'bottom-left', right: 'bottom-right', up: 'left', down: 'minimize' },
  'bottom-right': { left: 'bottom-left', right: 'bottom-right', up: 'right', down: 'minimize' },
}
export const nextTile = (from: Tile | 'max' | null, direction: Direction): TileStep => STEPS[from ?? 'none'][direction]

export const isHalf = (tile?: Tile | null): tile is 'left' | 'right' => tile === 'left' || tile === 'right'
export const otherHalf = (tile: 'left' | 'right'): 'left' | 'right' => (tile === 'left' ? 'right' : 'left')
