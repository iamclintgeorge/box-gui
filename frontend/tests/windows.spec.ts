import { beforeEach, describe, expect, it } from 'vitest'
import { state, openApp, close, minimize, toggleMaximize, setScreen, initialGeometry, keepReachable, findWindow, MENU_BAR_HEIGHT, KEEP_VISIBLE } from '../src/windows'
import { snapFor, snapGeometry, resized, startMove, onPointerMove, endGesture, snapPreview } from '../src/gestures'

const pilot = { id: 'pilot', title: 'Pilot', url: 'http://pilot.box.localhost/', kind: 'pilot' }
const harbor = { id: 'harbor', title: 'Harbor', url: 'http://harbor.box.localhost/', kind: 'harbor' }

function pointer(x: number, y: number, buttons = 1) {
  return { clientX: x, clientY: y, buttons, button: 0, pointerId: 1, preventDefault() {}, stopPropagation() {}, currentTarget: null } as unknown as PointerEvent
}

beforeEach(() => {
  state.windows = []
  state.activeId = null
  state.gesture = false
  setScreen(1280, 800)
})

describe('windows', () => {
  it('opens one window per app and focuses it', () => {
    openApp(pilot)
    openApp(harbor)
    openApp(pilot)
    expect(state.windows.map((w) => w.app.id)).toEqual(['pilot', 'harbor'])
    expect(state.activeId).toBe('pilot')
  })

  it('a new window fits a small or portrait screen', () => {
    const geometry = initialGeometry(0, { w: 810, h: 1440 })
    expect(geometry.w).toBe(794)
    expect(geometry.x + geometry.w).toBeLessThanOrEqual(810)
    expect(geometry.y).toBeGreaterThanOrEqual(MENU_BAR_HEIGHT)
  })

  it('may hang off an edge, but keeps part of the title bar on screen', () => {
    const off = keepReachable({ x: -5000, y: -50, w: 1000, h: 600 })
    expect(off.x).toBe(KEEP_VISIBLE - 1000)
    expect(off.y).toBe(MENU_BAR_HEIGHT)
    expect(keepReachable({ x: 5000, y: 5000, w: 1000, h: 600 })).toMatchObject({ x: 1280 - KEEP_VISIBLE, y: 800 - MENU_BAR_HEIGHT })
    expect(keepReachable({ x: 1000, y: 400, w: 1000, h: 600 }).x).toBe(1000)
  })

  it('maximize fills below the menu bar and restores', () => {
    openApp(pilot)
    const before = { ...findWindow('pilot')!.geometry }
    toggleMaximize('pilot')
    expect(findWindow('pilot')!.geometry).toEqual({ x: 0, y: MENU_BAR_HEIGHT, w: 1280, h: 800 - MENU_BAR_HEIGHT })
    toggleMaximize('pilot')
    expect(findWindow('pilot')!.geometry).toEqual(before)
  })

  it('closing or minimizing the front window focuses the next one', () => {
    openApp(pilot)
    openApp(harbor)
    minimize('harbor')
    expect(state.activeId).toBe('pilot')
    close('pilot')
    expect(state.activeId).toBe(null)
  })

  it('re-fits open windows when the screen shrinks', () => {
    openApp(pilot)
    setScreen(700, 900)
    const g = findWindow('pilot')!.geometry
    expect(g.w).toBeLessThanOrEqual(700)
    expect(g.x).toBeLessThanOrEqual(700 - KEEP_VISIBLE)
  })
})

describe('gestures', () => {
  it('snaps to the left and right halves and to the top', () => {
    expect(snapFor(2, 400)).toBe('left')
    expect(snapFor(1279, 400)).toBe('right')
    expect(snapFor(600, MENU_BAR_HEIGHT + 2)).toBe('top')
    expect(snapFor(600, 400)).toBe(null)
    expect(snapGeometry('left')).toEqual({ x: 0, y: MENU_BAR_HEIGHT, w: 640, h: 800 - MENU_BAR_HEIGHT })
    expect(snapGeometry('right').x).toBe(640)
  })

  it('a drag released on the left edge fills the left half', () => {
    openApp(pilot)
    startMove('pilot', pointer(500, 100))
    onPointerMove(pointer(2, 300))
    expect(snapPreview.snap).toBe('left')
    endGesture()
    expect(findWindow('pilot')!.geometry).toEqual(snapGeometry('left'))
    expect(state.gesture).toBe(false)
  })

  it('a move with no button held ends the drag instead of sticking', () => {
    openApp(pilot)
    startMove('pilot', pointer(500, 100))
    onPointerMove(pointer(540, 140))
    const dropped = { ...findWindow('pilot')!.geometry }
    onPointerMove(pointer(900, 600, 0))
    onPointerMove(pointer(1000, 700, 0))
    expect(findWindow('pilot')!.geometry).toEqual(dropped)
    expect(state.gesture).toBe(false)
  })

  it('resizing from the west edge moves the origin and respects the minimum', () => {
    const start = { x: 200, y: 100, w: 800, h: 600 }
    expect(resized(start, 'w', -100, 0)).toEqual({ x: 100, y: 100, w: 900, h: 600 })
    expect(resized(start, 'w', 700, 0).w).toBe(420)
    expect(resized(start, 'se', 50, 40)).toEqual({ x: 200, y: 100, w: 850, h: 640 })
  })
})
