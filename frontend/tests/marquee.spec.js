// Marquee selection: the box maths, what it selects, and the press/drag/release gesture. jsdom lays
// nothing out, so each element is given its rectangle by hand.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { Marquee, boxBetween, marqueeSelection, overlaps, scrollStep } from '../src/desktop/marquee'

describe('the box', () => {
  it('is the same whichever way it is dragged', () => {
    const box = { x: 10, y: 20, w: 30, h: 40 }
    expect(boxBetween({ x: 10, y: 20 }, { x: 40, y: 60 })).toEqual(box)
    expect(boxBetween({ x: 40, y: 60 }, { x: 10, y: 20 })).toEqual(box)
  })

  it('touches an item it only partly covers, not one it just borders', () => {
    const item = { x: 100, y: 100, w: 50, h: 50 }
    expect(overlaps({ x: 0, y: 0, w: 101, h: 101 }, item)).toBe(true)
    expect(overlaps({ x: 0, y: 0, w: 100, h: 200 }, item)).toBe(false)
  })
})

describe('marqueeSelection', () => {
  it('replaces, or with a modifier flips what it touches', () => {
    expect(marqueeSelection(['a', 'b'], ['b', 'c'], false)).toEqual(['b', 'c'])
    expect(marqueeSelection(['a', 'b'], ['b', 'c'], true)).toEqual(['a', 'c'])
  })
})

describe('scrollStep', () => {
  it('scrolls only near an edge, faster further out, up to a limit', () => {
    expect(scrollStep(50, 0, 100)).toBe(0)
    expect(scrollStep(85, 0, 100)).toBe(1)
    expect(scrollStep(100, 0, 100)).toBe(4)
    expect(scrollStep(-24, 0, 100)).toBe(-10)
    expect(scrollStep(9999, 0, 100)).toBe(18)
  })
})

describe('the gesture', () => {
  let area, marquee, selection

  const place = (el, left, top, width, height) => {
    el.getBoundingClientRect = () => ({ left, top, width, height, right: left + width, bottom: top + height })
  }
  const fire = (type, x, y, init = {}) => {
    const event = new MouseEvent(type, { clientX: x, clientY: y, buttons: 1, ...init })
    area.dispatchEvent(event)
    return event
  }
  const escape = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))

  beforeEach(() => {
    selection = []
    area = document.createElement('div')
    place(area, 0, 0, 500, 500)
    for (const name of ['clientWidth', 'clientHeight', 'scrollWidth', 'scrollHeight']) Object.defineProperty(area, name, { value: 500 })
    for (const [key, top] of [['a', 0], ['b', 100], ['c', 200]]) {
      const item = document.createElement('div')
      item.setAttribute('data-item', key)
      place(item, 100, top, 50, 50)
      area.append(item)
    }
    marquee = new Marquee({ area: () => area, itemAttribute: 'data-item', selected: () => selection, select: (keys) => { selection = keys } })
    area.addEventListener('pointerdown', (e) => marquee.begin(e))
  })
  afterEach(() => marquee.stop())

  it('selects as the box grows and lets go as it shrinks', () => {
    fire('pointerdown', 300, 300)
    fire('pointermove', 120, 120)
    expect(selection).toEqual(['b', 'c'])
    fire('pointermove', 120, 220)
    expect(selection).toEqual(['c'])
    fire('pointerup', 120, 220)
    expect(selection).toEqual(['c'])
    expect(marquee.box.value).toBe(null)
  })

  it('a plain press clears at once, and a shaky click draws no box', () => {
    selection = ['a']
    fire('pointerdown', 300, 300)
    fire('pointermove', 301, 301)
    expect(selection).toEqual([])
    expect(marquee.box.value).toBe(null)
  })

  it('Shift keeps the old selection and flips what the box touches', () => {
    selection = ['a', 'c']
    fire('pointerdown', 300, 300, { shiftKey: true })
    fire('pointermove', 120, 120)
    expect(selection).toEqual(['a', 'b'])
  })

  it('Escape puts the old selection back', () => {
    selection = ['a']
    fire('pointerdown', 300, 300)
    fire('pointermove', 120, 120)
    escape()
    expect(selection).toEqual(['a'])
    expect(marquee.box.value).toBe(null)
    fire('pointermove', 120, 20)
    expect(selection).toEqual(['a'])
  })

  it('ignores the right button, and a release it never heard ends the drag', () => {
    selection = ['a']
    fire('pointerdown', 300, 300, { button: 2 })
    expect(selection).toEqual(['a'])
    fire('pointerdown', 300, 300)
    fire('pointermove', 120, 120)
    fire('pointermove', 0, 0, { buttons: 0 })
    expect(marquee.box.value).toBe(null)
    expect(selection).toEqual(['b', 'c'])
  })
})
