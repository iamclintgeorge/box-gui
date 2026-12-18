// Window geometry: windows fit the desktop (small and portrait screens), and a drag always ends
// even when its release is never heard.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { useOS } from '../src/desktop/index'
import { fitToDesktop, keepReachable, snapTarget, gesture, desktopRef } from '../src/desktop/geometry'
import { initRegistry } from '../src/registry'
import { bootWith as osBoot } from './fixtures/os-boot'

const os = useOS()
const base = { x: 70, y: 56, w: 1080, h: 700, z: 1, min: false, max: false }

function pointer(type, x, y, buttons) {
  const event = new MouseEvent(type, { clientX: x, clientY: y, buttons, button: 0, cancelable: true })
  return Object.assign(event, { pointerId: 1 })
}

beforeEach(() => {
  initRegistry(osBoot())
  os.state.windows = []
  os.state.geo = {}
  os.state.activeId = null
  os.state.split = null
  desktopRef.w = 1280
  desktopRef.h = 800
})

afterEach(() => os.onPointerUp())

describe('fitToDesktop', () => {
  it('leaves a window that already fits untouched', () => {
    expect(fitToDesktop(base, 1920, 1080)).toEqual(base)
  })

  it('shrinks and moves a window to fit a portrait screen', () => {
    const fitted = fitToDesktop(base, 810, 1440)
    expect(fitted.w).toBe(794)
    expect(fitted.x).toBe(8)
    expect(fitted.x + fitted.w).toBe(802)
    expect(fitted.h).toBe(700)
  })

  it('keeps the window below the menu bar and inside a short screen', () => {
    const fitted = fitToDesktop({ ...base, y: 600 }, 1280, 600)
    expect(fitted.y).toBeGreaterThanOrEqual(34)
    expect(fitted.y + fitted.h).toBeLessThanOrEqual(600)
  })

  it('brings a window dragged off screen back on', () => {
    const fitted = fitToDesktop({ ...base, x: 2000, y: 5 }, 1280, 800)
    expect(fitted.x).toBe(1280 - 1080)
    expect(fitted.y).toBe(34)
  })

  it('never changes a maximized or minimized window', () => {
    const maximized = { ...base, w: 3000, max: true }
    expect(fitToDesktop(maximized, 800, 600)).toBe(maximized)
    const minimized = { ...base, x: 5000, min: true }
    expect(fitToDesktop(minimized, 800, 600)).toBe(minimized)
  })

  it('applies to open windows and follows a viewport resize', () => {
    os.openApp('frappe')
    expect(os.geoMap.value['app:frappe'].w).toBe(1080)
    desktopRef.w = 700
    expect(os.geoMap.value['app:frappe'].w).toBe(700)
  })
})

describe('dragging a window', () => {
  it('follows the pointer while the button is held', () => {
    os.openApp('frappe')
    const start = { ...os.geoMap.value['app:frappe'] }
    os.startDrag('app:frappe', pointer('pointerdown', 100, 100, 1))
    os.onPointerMove(pointer('pointermove', 140, 130, 1))
    expect(os.geoMap.value['app:frappe'].x).toBe(start.x + 40)
    expect(os.geoMap.value['app:frappe'].y).toBe(start.y + 30)
  })

  it('stops when a move arrives with no button held (the release was missed)', () => {
    os.openApp('frappe')
    os.startDrag('app:frappe', pointer('pointerdown', 100, 100, 1))
    os.onPointerMove(pointer('pointermove', 140, 130, 1))
    const dropped = { ...os.geoMap.value['app:frappe'] }
    os.onPointerMove(pointer('pointermove', 400, 400, 0))
    os.onPointerMove(pointer('pointermove', 500, 500, 0))
    expect(os.geoMap.value['app:frappe'].x).toBe(dropped.x)
    expect(os.geoMap.value['app:frappe'].y).toBe(dropped.y)
  })

  it('captures the pointer so a release over an iframe still ends the drag', () => {
    os.openApp('frappe')
    const captured = []
    const event = pointer('pointerdown', 100, 100, 1)
    Object.defineProperty(event, 'currentTarget', { value: { setPointerCapture: (id) => captured.push(id) } })
    os.startDrag('app:frappe', event)
    expect(captured).toEqual([1])
  })
})

describe('placing a window', () => {
  it('may hang off a side edge, but its title bar stays reachable', () => {
    expect(keepReachable({ ...base, x: -5000, y: -50 }, 1280, 800)).toMatchObject({ x: 80 - 1080, y: 34 })
    expect(keepReachable({ ...base, x: 5000, y: 5000 }, 1280, 800)).toMatchObject({ x: 1200, y: 766 })
    expect(keepReachable({ ...base, x: 900 }, 1280, 800).x).toBe(900)
  })

  it('offers a half at each side, the whole screen at the menu bar, and nothing elsewhere', () => {
    expect(snapTarget(2, 400, 1280, 800)).toMatchObject({ edge: 'left', x: 0, w: 640, y: 34, h: 766 })
    expect(snapTarget(1279, 400, 1280, 800)).toMatchObject({ edge: 'right', x: 640, w: 640 })
    expect(snapTarget(2, 40, 1280, 800)).toMatchObject({ edge: 'top-left', x: 0, y: 34, w: 640, h: 383 })
    expect(snapTarget(1279, 790, 1280, 800)).toMatchObject({ edge: 'bottom-right', x: 640, y: 417, h: 383 })
    expect(snapTarget(600, 10, 1280, 800).edge).toBe('top')
    expect(snapTarget(600, 400, 1280, 800)).toBeNull()
  })

  it('fills the half it is dropped on, and gets its size back when dragged away', () => {
    os.openApp('frappe')
    const geo = () => os.geoMap.value['app:frappe']
    const { w, h } = geo()
    os.startDrag('app:frappe', pointer('pointerdown', 300, 60, 1))
    expect(gesture.active).toBe(true)
    os.onPointerMove(pointer('pointermove', 2, 300, 1))
    os.onPointerUp()
    expect(geo()).toMatchObject({ x: 0, y: 34, w: 640, h: 766 })
    expect(gesture).toMatchObject({ active: false, snap: null })
    os.startDrag('app:frappe', pointer('pointerdown', 320, 50, 1))
    os.onPointerMove(pointer('pointermove', 500, 200, 1))
    os.onPointerUp()
    expect(geo()).toMatchObject({ w, h })
  })

  it('keeps filling its half when the screen changes size', () => {
    os.openApp('frappe')
    os.tileStep('app:frappe', 'right')
    desktopRef.w = 1000
    expect(os.geoMap.value['app:frappe']).toMatchObject({ x: 500, w: 500 })
  })

  it('dragging a maximized window down gives it its own size, but a small shake does not', () => {
    os.openApp('frappe')
    const { w } = os.geoMap.value['app:frappe']
    os.toggleZoom('app:frappe')
    os.startDrag('app:frappe', pointer('pointerdown', 640, 50, 1))
    os.onPointerMove(pointer('pointermove', 641, 51, 1))
    expect(os.geoMap.value['app:frappe'].max).toBe(true)
    os.onPointerMove(pointer('pointermove', 640, 250, 1))
    os.onPointerUp()
    expect(os.geoMap.value['app:frappe']).toMatchObject({ max: false, w, x: 640 - w / 2 })
  })

  it('maximizes from the top edge and keeps its own size to restore to', () => {
    os.openApp('frappe')
    const { w } = os.geoMap.value['app:frappe']
    os.startDrag('app:frappe', pointer('pointerdown', 300, 60, 1))
    os.onPointerMove(pointer('pointermove', 300, 5, 1))
    os.onPointerUp()
    expect(os.geoMap.value['app:frappe'].max).toBe(true)
    os.toggleZoom('app:frappe')
    expect(os.geoMap.value['app:frappe']).toMatchObject({ max: false, w })
  })
})
