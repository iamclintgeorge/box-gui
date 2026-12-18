// Keyboard tiling, snap assist, virtual desktops and the overview's layout.
import { beforeEach, describe, expect, it } from 'vitest'
import { useOS } from '../src/desktop'
import { desktopRef } from '../src/desktop/geometry'
import { shrinkToFit } from '../src/desktop/overview'
import { nextTile } from '../src/desktop/tiling'
import { shortcutList } from '../src/actions'
import { initRegistry } from '../src/registry'

const os = useOS()
const geo = (id) => os.geoMap.value[id]
const [A, B] = ['app:frappe', 'app:frappe#2']

beforeEach(() => {
  initRegistry(null)
  Object.assign(os.state, { windows: [], geo: {}, activeId: null, split: null, spaces: 1, space: 0, snapAssist: null, overview: false })
  Object.assign(desktopRef, { w: 1280, h: 800 })
  os.openApp('frappe')
  os.newAppWindow('frappe')
})

describe('tiling with the arrow keys', () => {
  it('goes to a half, then a quarter, and back to its own size', () => {
    const { w, h } = geo(B)
    os.tileStep(B, 'left')
    expect(geo(B)).toMatchObject({ tile: 'left', x: 0, w: 640, h: 766 })
    os.tileStep(B, 'up')
    expect(geo(B)).toMatchObject({ tile: 'top-left', h: 383 })
    os.tileStep(B, 'down'); os.tileStep(B, 'right')
    expect(geo(B)).toMatchObject({ w, h })
    expect(geo(B).tile).toBeUndefined()
  })

  it('up maximizes, down goes back, down again minimizes', () => {
    os.tileStep(B, 'up')
    expect(geo(B).max).toBe(true)
    os.tileStep(B, 'down')
    expect(geo(B).max).toBe(false)
    os.tileStep(B, 'down')
    expect(geo(B).min).toBe(true)
  })

  it('every step leads somewhere', () => {
    for (const from of [null, 'max', 'left', 'right', 'top-left', 'top-right', 'bottom-left', 'bottom-right'])
      for (const to of ['left', 'right', 'up', 'down']) expect(nextTile(from, to)).toBeTruthy()
  })
})

describe('snap assist', () => {
  it('offers the other half, and the chosen window fills it', () => {
    os.tileStep(B, 'left')
    expect(os.state.snapAssist).toEqual({ tile: 'right', beside: B })
    os.chooseForHalf(A)
    expect(geo(A)).toMatchObject({ tile: 'right', x: 640, w: 640 })
    expect(os.state.activeId).toBe(A)
    expect(os.state.snapAssist).toBe(null)
  })

  it('offers nothing when the other half is taken, or there is no other window', () => {
    os.tileStep(A, 'right'); os.dismissSnapAssist()
    os.tileStep(B, 'left')
    expect(os.state.snapAssist).toBe(null)
    os.closeWin(A); os.tileStep(B, 'right'); os.tileStep(B, 'left')
    expect(os.state.snapAssist).toBe(null)
  })
})

describe('virtual desktops', () => {
  it('shows only the windows of the current one', () => {
    os.moveToSpace(B, 1)
    expect(os.state.spaces).toBe(2)
    expect([os.isShown(A), os.isShown(B), os.state.activeId]).toEqual([true, false, A])
    os.goToSpace(1)
    expect([os.isShown(A), os.isShown(B), os.state.activeId]).toEqual([false, true, B])
  })

  it('focusing a window goes to its desktop, and a new one opens on the current', () => {
    os.moveToSpace(B, 1)
    os.activateWin(B)
    expect(os.state.space).toBe(1)
    os.openFinder()
    expect(os.spaceOf('finder')).toBe(1)
  })

  it('removing one moves its windows to the desktop before it', () => {
    os.moveToSpace(B, 2)
    os.moveToSpace(A, 1)
    os.removeSpace(1)
    expect([os.state.spaces, os.spaceOf(A), os.spaceOf(B)]).toEqual([2, 0, 1])
  })

  it('closing the last window on a desktop does not jump to another', () => {
    os.moveToSpace(B, 1); os.goToSpace(1)
    os.closeWin(B)
    expect([os.state.space, os.state.activeId]).toEqual([1, null])
  })
})

it('the overview fits every window in without overlap', () => {
  const area = { x: 60, y: 170, w: 1160, h: 580 }
  const windows = Array.from({ length: 5 }, (_, i) => ({ id: 'w' + i, rect: { x: i * 40, y: 40, w: 1080, h: 700 } }))
  const places = Object.values(shrinkToFit(windows, area))
  expect(places.length).toBe(5)
  for (const p of places) {
    expect(p.x >= area.x && p.y >= area.y && p.x + p.w <= area.x + area.w + 0.5 && p.y + p.h <= area.y + area.h + 0.5).toBe(true)
    for (const q of places) if (p !== q) expect(p.x + p.w <= q.x || q.x + q.w <= p.x || p.y + p.h <= q.y || q.y + q.h <= p.y).toBe(true)
  }
})

it('no two shortcuts share a key', () => {
  const keys = shortcutList(os).flatMap((group) => group.items.map((item) => item.keys))
  expect(new Set(keys).size).toBe(keys.length)
})
