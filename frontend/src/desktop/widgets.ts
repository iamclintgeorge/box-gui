// Widgets on the desktop: small live cards under the windows, saved with the rest of the desktop.
import { desktopRef } from './geometry'
import { state } from './state'
import type { DeskCard, Widget, WidgetKind } from '@/types'

export const WIDGET_W = 260
const GAP = 16, LEFT = 84, TOP = 50
const HEIGHTS: Record<WidgetKind, number> = { health: 176, todos: 236, calendar: 292, card: 106, note: 176 }
export const widgetHeight = (kind: WidgetKind): number => HEIGHTS[kind]

export function addWidget(kind: WidgetKind, card?: DeskCard): void {
  const id = `${kind}-${Date.now().toString(36)}`
  state.widgets.push({ id, kind, ...freePlace(HEIGHTS[kind]), ...(card ? { card } : {}) })
}
export const removeWidget = (id: string): void => { state.widgets = state.widgets.filter((widget) => widget.id !== id) }
export const widgetById = (id: string): Widget | undefined => state.widgets.find((widget) => widget.id === id)

// Down the left side, then in the next column: the icons start from the right.
function freePlace(height: number): { x: number; y: number } {
  const overlaps = (x: number, y: number) =>
    state.widgets.some((w) => x < w.x + WIDGET_W + GAP && w.x < x + WIDGET_W + GAP && y < w.y + HEIGHTS[w.kind] + GAP && w.y < y + height + GAP)
  for (let x = LEFT; x + WIDGET_W < desktopRef.w; x += WIDGET_W + GAP)
    for (let y = TOP; y + height < desktopRef.h; y += GAP) if (!overlaps(x, y)) return { x, y }
  return { x: LEFT, y: TOP }
}

// Where a widget shows: its own place, moved in when the screen is smaller than it was.
export function shownAt(widget: Widget): { x: number; y: number } {
  const keep = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max))
  return { x: keep(widget.x, 0, desktopRef.w - WIDGET_W), y: keep(widget.y, 40, desktopRef.h - HEIGHTS[widget.kind]) }
}

const KINDS = Object.keys(HEIGHTS)
export function readWidgets(saved: unknown): Widget[] {
  if (!Array.isArray(saved)) return []
  return saved.filter((w) => w && KINDS.includes(w.kind) && typeof w.id === 'string' && Number.isFinite(w.x) && Number.isFinite(w.y) && (w.kind !== 'card' || w.card?.name))
}
