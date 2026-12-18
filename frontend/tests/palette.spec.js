// The palette's rows: sums, open windows, and what the menus offer.
import { beforeEach, describe, expect, it, vi } from 'vitest'
vi.mock('../src/data/api', async (real) => ({ ...(await real()), call: vi.fn(() => Promise.resolve([])) }))
import { calculate } from '../src/desktop/calculator'
import { useOS } from '../src/desktop'
import { initPaletteCommands } from '../src/actions'
import { initRegistry } from '../src/registry'
import { dockTileOptions } from '../src/components/Dock/tile-menu'

describe('calculate', () => {
  it.each([
    ['2+3*4', 14], ['(2+3)*4', 20], ['10/4', 2.5], ['2^3^2', 512], ['-2^2', -4], ['200*18%', 36],
    ['1,200 + 50', 1250], ['0.1+0.2', 0.3], ['5 × 6 =', 30], ['3--2', 5],
  ])('%s is %d', (text, answer) => expect(calculate(text)).toBe(answer))

  it.each(['42', 'ToDo', '2026-', '1/0', '(2+3', '2+', '', 'alert(1)', '1..2+3'])('%j is not a sum', (text) => {
    expect(calculate(text)).toBe(null)
  })
})

describe('rows', () => {
  const os = useOS()
  const find = (query) => {
    os.state.paletteQuery = query
    return os.paletteResults.value
  }
  beforeEach(() => {
    initRegistry(null)
    Object.assign(os.state, { windows: [], geo: {}, activeId: null, spaces: 1, space: 0, paletteOpen: true })
    initPaletteCommands(os, () => false)
  })

  it('puts the answer to a sum first', () => {
    expect(find('12*12')[0]).toMatchObject({ kindLabel: 'Answer', label: '144' })
  })

  it('runs a menu verb, with its shortcut beside it', () => {
    os.openApp('frappe')
    const row = find('minimize').find((item) => item.label === 'Minimize')
    expect(row).toMatchObject({ sub: 'Window', shortcut: 'Alt+M' })
    row.run()
    expect(os.geoMap.value['app:frappe'].min).toBe(true)
    expect(os.state.paletteOpen).toBe(false)
  })

  it('names a submenu verb by its parent', () => {
    expect(find('dark').map((item) => item.label)).toContain('Theme: Dark Mode')
  })

  it('finds an open window and brings it forward', () => {
    os.openSettings()
    os.openApp('frappe')
    find('settings').find((item) => item.kindLabel === 'Window').run()
    expect(os.state.activeId).toBe('settings')
  })
})

it('a dock tile lists its windows and its app\'s verbs; a running app can be kept', () => {
  const os = useOS()
  const labels = (tile) => dockTileOptions(tile, os).map((o) => (o.separator ? '-' : o.label))
  const windows = [{ id: 'app:frappe', title: 'ToDo', active: true }]
  expect(labels({ appId: 'frappe', windows })).toEqual(['ToDo', '-', 'Keep in Dock', '-', 'New Window', 'Hide', 'Quit'])
  expect(labels({ appId: 'frappe', windows, pin: { region: 'dock', ref: { doctype: 'ToDo', view: 'list' } } })).not.toContain('Quit')
})
