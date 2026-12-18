// Leaving windows behind: quitting and hiding an app, a record that was deleted, and the draft a
// Duplicate opens with.
import { beforeEach, describe, expect, it } from 'vitest'
import { state } from '../src/desktop/state'
import { cancelCloseWin, confirmCloseWin, forgetRecord, hideApp, openNewWith, quitApp } from '../src/desktop/windows'
import { geoMap } from '../src/desktop/geometry'
import { entryFor, windowIsDirty } from '../src/desktop/working-state'
import { dashboardSurface, formSurface, listSurface } from '../src/surface'
import { copyOf } from '../src/components/Form/draft'

const open = (id, surface) => state.windows.push({ id, surface, back: [], fwd: [] })
const soil = (id) => Object.assign(entryFor(id, 'form:ToDo:1', 'ephemeral'), { value: {}, dirty: true })
const ids = () => state.windows.map((w) => w.id)

beforeEach(() => {
  Object.assign(state, { windows: [], geo: {}, workingState: {}, activeId: null, closeConfirm: null, split: null })
  for (const id of ['app:crm', 'app:crm#2', 'app:crm#3']) open(id, dashboardSurface('crm'))
  open('app:frappe', dashboardSurface('frappe'))
})

describe('quitApp', () => {
  it('closes every window of the app and nothing else', () => {
    quitApp('crm')
    expect(ids()).toEqual(['app:frappe'])
  })

  it('asks about each window with unsaved changes in turn', () => {
    soil('app:crm'); soil('app:crm#2')
    quitApp('crm')
    expect(ids()).toEqual(['app:crm', 'app:crm#2', 'app:frappe'])
    expect(state.closeConfirm).toBe('app:crm')
    confirmCloseWin()
    expect(state.closeConfirm).toBe('app:crm#2')
    confirmCloseWin()
    expect(ids()).toEqual(['app:frappe'])
  })

  it('stops asking once one is kept', () => {
    soil('app:crm'); soil('app:crm#2')
    quitApp('crm')
    cancelCloseWin()
    expect(state.closeConfirm).toBe(null)
    expect(ids()).toEqual(['app:crm', 'app:crm#2', 'app:frappe'])
  })
})

it('hideApp minimizes all of the app\'s windows', () => {
  hideApp('crm')
  expect(ids().filter((id) => geoMap.value[id].min)).toEqual(['app:crm', 'app:crm#2', 'app:crm#3'])
})

it('forgetRecord sends windows on the record to its list and drops it from their history', () => {
  state.windows = []
  open('app:a', formSurface('ToDo', '1'))
  open('app:b', listSurface('ToDo'))
  state.windows[1].back = [formSurface('ToDo', '1'), formSurface('ToDo', '2')]
  forgetRecord('ToDo', '1')
  expect(state.windows[0].surface).toEqual(listSurface('ToDo'))
  expect(state.windows[1].back).toEqual([formSurface('ToDo', '2')])
})

it('openNewWith opens a create form holding an unsaved draft', () => {
  openNewWith('app:crm', 'ToDo', { description: 'x' })
  expect(state.windows[0].surface.recordName).toBe('new')
  expect(windowIsDirty('app:crm')).toBe(true)
})

it('copyOf leaves out identity, history, No Copy fields and passwords, also in child rows', () => {
  const fields = [{ fieldname: 'serial', fieldtype: 'Data', no_copy: true }, { fieldname: 'key', fieldtype: 'Password' }]
  const record = { name: 'A', owner: 'x', docstatus: 1, _user_tags: 't', serial: '9', key: '***', title: 'T', items: [{ name: 'r1', parent: 'A', qty: 2 }] }
  expect(copyOf(record, fields)).toEqual({ title: 'T', items: [{ qty: 2 }] })
})
