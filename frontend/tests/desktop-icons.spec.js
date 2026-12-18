// Arrow keys among icons, undoing changes to them, tidying them, and the widgets beside them.
import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../src/data/api', async (real) => ({ ...(await real()), callPost: vi.fn(() => Promise.resolve()) }))
import { callPost } from '../src/data/api'
import { nextInDirection } from '../src/desktop/arrow-keys'
import { desktopRef } from '../src/desktop/geometry'
import { state } from '../src/desktop/state'
import { addWidget, readWidgets, shownAt, WIDGET_W, widgetHeight } from '../src/desktop/widgets'
import { fileKind, recordOf } from '../src/desktop/quick-look'
import { initPlacements, removeResolvedPlacement, usePlacements, writePlacementOverride } from '../src/placements'
import { cleanUpDesktop } from '../src/placements/arrange'
import { canUndo, redoPlacement, undoPlacement } from '../src/placements/undo'
import { previewRows } from '../src/components/quick-look-rows'
import { plainText } from '../src/data/plain-text'
import { inOrder, stepsOf } from '../src/components/Finder/files'

const pin = (app, column, row, over = {}) => ({ region: 'desktop', ref: { app }, position: { column, row }, inherited: true, ...over })
const layout = () => usePlacements().desktop().map((p) => `${p.ref.app}@${p.position.column},${p.position.row}`)
const turn = () => Promise.resolve()

describe('arrow keys', () => {
  const grid = [0, 1, 2].flatMap((x) => [0, 1, 2].map((y) => ({ key: `${x}${y}`, x: x * 100, y: y * 98 })))
  it('goes to the neighbour that way, and stops at the edge', () => {
    expect(['left', 'right', 'up', 'down'].map((way) => nextInDirection(grid, '11', way))).toEqual(['01', '21', '10', '12'])
    expect(nextInDirection(grid, '00', 'left')).toBe(null)
  })
  it('crosses a gap to the item straight ahead rather than a closer one to the side', () => {
    const items = [{ key: 'a', x: 0, y: 0 }, { key: 'side', x: 100, y: 98 }, { key: 'ahead', x: 200, y: 0 }]
    expect(nextInDirection(items, 'a', 'right')).toBe('ahead')
  })
})

describe('undo', () => {
  beforeEach(async () => {
    while (canUndo()) undoPlacement()
    await turn()
    initPlacements({ placements: [pin('a', 0, 0), pin('b', 0, 1)] })
    callPost.mockClear()
  })

  it('takes back a whole group move at once, and can do it again', async () => {
    writePlacementOverride({ region: 'desktop', ref: { app: 'a' }, position: { column: 3, row: 0 } })
    writePlacementOverride({ region: 'desktop', ref: { app: 'b' }, position: { column: 3, row: 1 } })
    await turn()
    undoPlacement()
    expect(layout()).toEqual(['a@0,0', 'b@0,1'])
    await turn()
    redoPlacement()
    expect(layout()).toEqual(['a@3,0', 'b@3,1'])
  })

  it('brings back a removed icon, which can be removed again the same way', async () => {
    removeResolvedPlacement(usePlacements().desktop()[0])
    expect(layout()).toEqual(['b@0,1'])
    await turn()
    undoPlacement()
    const back = usePlacements().desktop().find((p) => p.ref.app === 'a')
    expect(back).toMatchObject({ position: { column: 0, row: 0 }, inherited: true })
    expect(callPost).toHaveBeenLastCalledWith('box_gui.save_placement', expect.objectContaining({ hidden: 0 }))
  })

  it('removes an icon that was added, and forgets redo after a new change', async () => {
    writePlacementOverride({ region: 'desktop', ref: { app: 'c' }, position: { column: 1, row: 0 } })
    await turn()
    undoPlacement()
    expect(layout()).toEqual(['a@0,0', 'b@0,1'])
    await turn()
    writePlacementOverride({ region: 'desktop', ref: { app: 'a' }, label: 'Z' })
    await turn()
    redoPlacement()
    expect(layout()).toEqual(['a@0,0', 'b@0,1'])
  })

  it('clean up closes the gaps in the order the icons are in', () => {
    initPlacements({ placements: [pin('x', 4, 2), pin('y', 1, 3), pin('z', 1, 0)] })
    cleanUpDesktop()
    expect(layout().sort()).toEqual(['x@0,2', 'y@0,1', 'z@0,0'])
  })
})

describe('widgets', () => {
  beforeEach(() => { state.widgets = []; Object.assign(desktopRef, { w: 1280, h: 800 }) })

  it('each new one takes a free place', () => {
    for (const kind of ['health', 'todos', 'calendar', 'note', 'card']) addWidget(kind)
    const boxes = state.widgets.map((w) => ({ ...w, h: widgetHeight(w.kind) }))
    for (const a of boxes) for (const b of boxes)
      if (a !== b) expect(a.x + WIDGET_W <= b.x || b.x + WIDGET_W <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y).toBe(true)
  })

  it('shows inside a smaller screen without losing its place', () => {
    const widget = { id: 'w', kind: 'card', x: 1000, y: 600 }
    desktopRef.w = 800
    expect(shownAt(widget).x).toBe(800 - WIDGET_W)
    expect(widget.x).toBe(1000)
  })

  it('reads back only what it can draw', () => {
    const good = { id: 'a', kind: 'note', x: 1, y: 2, text: 'hi' }
    expect(readWidgets([good, { id: 'b', kind: 'clock', x: 1, y: 1 }, { id: 'c', kind: 'card', x: 1, y: 1 }, null])).toEqual([good])
    expect(readWidgets('junk')).toEqual([])
  })
})

describe('quick look', () => {
  it('lists what is filled in, as plain text', () => {
    const fields = [['title', 'Title', 'Data'], ['note', 'Note', 'Text Editor'], ['done', 'Done', 'Check'], ['off', 'Off', 'Check'], ['pw', 'Key', 'Password'], ['rows', 'Rows', 'Table']]
      .map(([fieldname, label, fieldtype]) => ({ fieldname, label, fieldtype }))
    const doc = { title: 'T', note: '<p>One</p><p>Two</p>', done: 1, off: 0, pw: '***', rows: [1, 2] }
    expect(previewRows(doc, fields, 'title')).toEqual([{ label: 'Note', value: 'One\nTwo' }, { label: 'Done', value: 'Yes' }, { label: 'Rows', value: '2 rows' }])
    expect(plainText('a < b')).toBe('a < b')
    expect(plainText('<p>One</p><p>Two &amp; three</p>')).toBe('One Two & three')
  })
  it('knows records from apps, and never runs an uploaded page', () => {
    expect(recordOf({ doctype: 'ToDo', view: 'form', name: 'x' })).toEqual({ doctype: 'ToDo', name: 'x' })
    expect(recordOf({ doctype: 'ToDo', view: 'list' })).toBe(null)
    expect([fileKind('a.PDF'), fileKind('a.html'), fileKind('zip')]).toEqual(['pdf', 'text', 'other'])
  })
})

it('files list folders first, and a folder\'s path reads as steps', () => {
  const items = [{ file_name: 'b10', is_folder: 0 }, { file_name: 'b9', is_folder: 0 }, { file_name: 'z', is_folder: 1 }]
  expect(inOrder(items).map((i) => i.file_name)).toEqual(['z', 'b9', 'b10'])
  expect(stepsOf('Home/Contracts')).toEqual([{ label: 'Files', folder: 'Home' }, { label: 'Contracts', folder: 'Home/Contracts' }])
})
