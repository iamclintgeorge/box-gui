// Dragging and resizing windows, with macOS-style edge snapping: drop a window on the left or right
// screen edge to fill that half, or on the top edge to maximize it. A gesture always ends, even when
// the button is released over an app's frame or outside the page.
import { reactive } from 'vue'
import { MENU_BAR_HEIGHT, MIN_HEIGHT, MIN_WIDTH, findWindow, focus, keepReachable, state } from './windows'
import type { Geometry } from './windows'

export type Edge = 'n' | 's' | 'e' | 'w' | 'ne' | 'nw' | 'se' | 'sw'
export type Snap = 'left' | 'right' | 'top' | null

// How close to a screen edge the pointer must be to offer a snap.
const SNAP_MARGIN = 6

interface Gesture {
  id: string
  kind: 'move' | 'resize'
  edge?: Edge
  startX: number
  startY: number
  start: Geometry
}

let gesture: Gesture | null = null

// The snap the current drag would land on, drawn as a preview outline.
export const snapPreview = reactive<{ snap: Snap; geometry: Geometry | null }>({ snap: null, geometry: null })

export function startMove(id: string, event: PointerEvent): void {
  begin(id, 'move', event)
}

export function startResize(id: string, edge: Edge, event: PointerEvent): void {
  event.stopPropagation()
  begin(id, 'resize', event, edge)
}

function begin(id: string, kind: Gesture['kind'], event: PointerEvent, edge?: Edge): void {
  const win = findWindow(id)
  if (!win || event.button !== 0) return
  event.preventDefault()
  ;(event.currentTarget as Element | null)?.setPointerCapture?.(event.pointerId)
  focus(id)
  if (kind === 'move' && win.maximized) {
    // Dragging a maximized window restores it under the pointer, as macOS does.
    const restore = win.restore ?? win.geometry
    win.maximized = false
    win.geometry = { ...restore, x: event.clientX - restore.w / 2, y: MENU_BAR_HEIGHT }
  }
  gesture = { id, kind, edge, startX: event.clientX, startY: event.clientY, start: { ...win.geometry } }
  state.gesture = true
}

export function onPointerMove(event: PointerEvent): void {
  if (!gesture) return
  // No button held means the release happened where we could not hear it: end the gesture.
  if (event.buttons === 0) return endGesture()
  const win = findWindow(gesture.id)
  if (!win) return endGesture()
  const dx = event.clientX - gesture.startX
  const dy = event.clientY - gesture.startY
  if (gesture.kind === 'move') {
    win.geometry = keepReachable({ ...gesture.start, x: gesture.start.x + dx, y: gesture.start.y + dy })
    updateSnap(snapFor(event.clientX, event.clientY))
  } else {
    win.geometry = resized(gesture.start, gesture.edge!, dx, dy)
  }
}

export function endGesture(): void {
  if (gesture && snapPreview.snap && snapPreview.geometry) {
    const win = findWindow(gesture.id)
    if (win) {
      win.restore = { ...gesture.start }
      win.geometry = { ...snapPreview.geometry }
      win.maximized = snapPreview.snap === 'top'
    }
  }
  gesture = null
  state.gesture = false
  updateSnap(null)
}

export function snapFor(x: number, y: number, screen = state.screen): Snap {
  if (y <= MENU_BAR_HEIGHT + SNAP_MARGIN) return 'top'
  if (x <= SNAP_MARGIN) return 'left'
  if (x >= screen.w - SNAP_MARGIN) return 'right'
  return null
}

export function snapGeometry(snap: Exclude<Snap, null>, screen = state.screen): Geometry {
  const h = screen.h - MENU_BAR_HEIGHT
  if (snap === 'top') return { x: 0, y: MENU_BAR_HEIGHT, w: screen.w, h }
  const w = Math.round(screen.w / 2)
  return { x: snap === 'left' ? 0 : screen.w - w, y: MENU_BAR_HEIGHT, w, h }
}

function updateSnap(snap: Snap): void {
  snapPreview.snap = snap
  snapPreview.geometry = snap ? snapGeometry(snap) : null
}

// West and north edges move the origin as they grow; every edge respects the minimum size.
export function resized(start: Geometry, edge: Edge, dx: number, dy: number): Geometry {
  const next = { ...start }
  if (edge.includes('e')) next.w = Math.max(MIN_WIDTH, start.w + dx)
  if (edge.includes('s')) next.h = Math.max(MIN_HEIGHT, start.h + dy)
  if (edge.includes('w')) {
    next.w = Math.max(MIN_WIDTH, start.w - dx)
    next.x = start.x + start.w - next.w
  }
  if (edge.includes('n')) {
    const top = Math.max(MENU_BAR_HEIGHT, start.y + dy)
    next.h = Math.max(MIN_HEIGHT, start.y + start.h - top)
    next.y = start.y + start.h - next.h
  }
  return next
}
