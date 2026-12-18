// Desktop grid: edge-anchored, resolution-independent cells (ADR-0023 "Grid cells, not pixels").
// A desktop placement carries a {column, row} cell, NEVER raw pixels — so a move authored on a 4K
// monitor reconstitutes on a laptop and admins can author for unknown screens. This module is the
// PURE math (snap a pointer drop to a cell, flow collisions to the next free cell, project a cell
// back to pixels for rendering). Kept free of Vue so vitest covers it without a DOM.
import type { PlacementPosition, ResolvedPlacement } from '@/types'

// The cell box and the desktop inset. Icons anchor to the desktop's TOP-RIGHT (matching today's
// hardcoded column): column 0 is the rightmost column, growing leftward; row 0 is the topmost,
// growing downward. Edge-anchoring is what keeps a cell meaningful across screen sizes.
export const CELL_W = 100
export const CELL_H = 98
// macOS's default icons are 64px on the desktop and 48px in the dock, but the artwork fills only 80%
// of that (824 of 1024 in Apple's icon grid). These are the sizes of the visible tile.
export const DESKTOP_ICON = 52
export const DOCK_ICON = 40
const INSET_RIGHT = 18
const INSET_TOP = 46

export interface Cell { column: number; row: number }
export interface Pixel { x: number; y: number }

// How many rows fit before a column wraps, given the usable desktop height. At least one row, so a
// tiny viewport never divides by zero or yields an empty grid.
export function rowsPerColumn(desktopHeight: number): number {
  return Math.max(1, Math.floor((desktopHeight - INSET_TOP) / CELL_H))
}

// The leftmost column that still fits on the screen.
function lastColumn(desktopWidth: number): number {
  return Math.max(0, Math.floor((desktopWidth - INSET_RIGHT) / CELL_W) - 1)
}

// Project a cell to the top-left pixel of its icon button. Column anchors from the right edge:
// the rightmost column (0) sits at desktopWidth - INSET_RIGHT - CELL_W, each further column one
// CELL_W left. Row anchors from the top. This is the only place pixels are computed.
export function cellToPixel(cell: Cell, desktopWidth: number): Pixel {
  return {
    x: desktopWidth - INSET_RIGHT - CELL_W * (cell.column + 1),
    y: INSET_TOP + CELL_H * cell.row,
  }
}

// Snap a pointer drop (top-left of the dragged icon, in desktop-local pixels) to the nearest grid
// cell. Inverse of cellToPixel; clamped so a drop off any edge lands in the nearest cell on screen.
export function snapToCell(px: Pixel, desktopWidth: number, desktopHeight: number): Cell {
  const column = Math.round((desktopWidth - INSET_RIGHT - CELL_W - px.x) / CELL_W)
  const row = Math.round((px.y - INSET_TOP) / CELL_H)
  const maxRow = rowsPerColumn(desktopHeight) - 1
  return { column: Math.max(0, Math.min(lastColumn(desktopWidth), column)), row: Math.max(0, Math.min(maxRow, row)) }
}

// A stable key for a cell, for occupancy lookups.
export const cellKey = (c: Cell): string => c.column + ',' + c.row

// Walk the grid in a deterministic order (row by row within a column, then the next column) and
// return the first cell not in `taken`. Used both to flow a collided drop to a free cell and to
// auto-place a pin the server delivered without a position. Wraps a full column at desktopHeight.
export function nextFreeCell(taken: Set<string>, desktopHeight: number, start: Cell = { column: 0, row: 0 }): Cell {
  const rows = rowsPerColumn(desktopHeight)
  for (let column = start.column; column < start.column + 200; column++) {
    const fromRow = column === start.column ? start.row : 0
    for (let row = fromRow; row < rows; row++) {
      const cell = { column, row }
      if (!taken.has(cellKey(cell))) return cell
    }
  }
  return start // grid full (unreachable for any realistic desktop)
}

// The free cell for a drop at `start`: the next one along, or the first on the desktop when the columns
// after it are full, so a drop by the left edge never flows off the screen.
export function freeCellFrom(start: Cell, taken: Set<string>, desktopWidth: number, desktopHeight: number): Cell {
  const cell = nextFreeCell(taken, desktopHeight, start)
  return cell.column <= lastColumn(desktopWidth) ? cell : nextFreeCell(taken, desktopHeight)
}

// Resolve the dropped icon's target cell: snap the drop, then if that cell is already taken by
// ANOTHER pin, deterministically flow to the next free cell. `occupied` is every OTHER pin's cell.
export function resolveDrop(px: Pixel, occupied: Cell[], desktopWidth: number, desktopHeight: number): Cell {
  const taken = new Set(occupied.map(cellKey))
  return freeCellFrom(snapToCell(px, desktopWidth, desktopHeight), taken, desktopWidth, desktopHeight)
}

// Move several icons together: `px` is where the first one was dropped. The group keeps its shape and
// stops at the screen edges; an icon that lands on a taken cell flows to the next free one.
export function resolveGroupDrop(cells: Cell[], px: Pixel, occupied: Cell[], desktopWidth: number, desktopHeight: number): Cell[] {
  const target = snapToCell(px, desktopWidth, desktopHeight)
  const columns = shiftWithin(cells.map((c) => c.column), target.column - cells[0].column, lastColumn(desktopWidth))
  const rows = shiftWithin(cells.map((c) => c.row), target.row - cells[0].row, rowsPerColumn(desktopHeight) - 1)
  const taken = new Set(occupied.map(cellKey))
  return columns.map((column, i) => {
    const cell = freeCellFrom({ column, row: rows[i] }, taken, desktopWidth, desktopHeight)
    taken.add(cellKey(cell))
    return cell
  })
}

// Shift every value by the same amount, or by as much of it as keeps them all within 0..last.
function shiftWithin(values: number[], by: number, last: number): number[] {
  const shift = Math.max(-Math.min(...values), Math.min(last - Math.max(...values), by))
  return values.map((value) => value + shift)
}

// Assign a concrete cell to every desktop pin, in resolved-list order: a pin with a stored cell
// keeps it (collisions flow to the next free cell so two overrides never stack); a pin the server
// delivered without a position is auto-placed into the next free cell. Deterministic, so a desktop
// reconstitutes identically on reload and across devices. Returns parallel cells for the input list.
export function layoutDesktop(pins: ResolvedPlacement[], desktopHeight: number): Cell[] {
  const taken = new Set<string>()
  const rows = rowsPerColumn(desktopHeight)
  return pins.map((p) => {
    const pos = p.position as PlacementPosition | null | undefined
    const stored = pos && pos.column != null && pos.row != null ? { column: pos.column, row: pos.row } : null
    // A row below this screen's edge (the server puts every app in one column) wraps like a full column.
    const wanted = stored && stored.row >= rows ? { column: stored.column + Math.floor(stored.row / rows), row: stored.row % rows } : stored
    const cell = wanted && !taken.has(cellKey(wanted)) ? wanted : nextFreeCell(taken, desktopHeight, wanted ?? undefined)
    taken.add(cellKey(cell))
    return cell
  })
}
