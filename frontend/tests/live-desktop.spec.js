// Box GUI's live desktop: an app installed while the desktop is open joins it without a reload.
import { describe, it, expect, vi, beforeEach } from 'vitest'

vi.mock('@/box/session', () => ({ getChanges: vi.fn() }))

import { getChanges } from '@/box/session'
import { keepDesktopUpToDate, checkForChanges } from '@/box/live-desktop'
import { initRegistry, useRegistry, registerDoctype, getMeta } from '@/registry'
import { initPlacements, usePlacements } from '@/placements'
import { state } from '@/desktop/state'

const app = (name) => ({ type: 'app', name, target: '', sourceApp: name, order: 0, payload: { id: name, name } })
const pin = (name) => ({ region: 'dock', ref: { app: name }, position: { order: 0 }, inherited: true })
const boot = (version, ...names) => ({
  user: 'Administrator', csrf_token: 't', roles: [], permissions: {}, recents: [], workspaces: {}, wallpapers: [],
  box_version: version,
  registry: { schemaVersion: 1, contributions: names.map(app) },
  placements: names.map(pin),
})
const answer = (data) => getChanges.mockResolvedValue({ csrf_token: 't', boot: data })
const docked = () => usePlacements().dock().map((p) => p.ref.app)

describe('live desktop', () => {
  beforeEach(async () => {
    vi.useFakeTimers()
    state.windows = []
    const first = boot('v1', 'crm')
    initRegistry(first)
    initPlacements(first)
    answer(null)
    keepDesktopUpToDate(first)
    await vi.advanceTimersByTimeAsync(0)
  })

  it('adds a newly installed app to the dock, and asks from the new version next', async () => {
    answer(boot('v2', 'crm', 'firefox'))
    await checkForChanges()
    expect(docked()).toEqual(['crm', 'firefox'])
    expect(useRegistry().apps().some((a) => a.id === 'firefox')).toBe(true)
    answer(null)
    await checkForChanges()
    expect(getChanges).toHaveBeenLastCalledWith('v2')
  })

  it('keeps what open windows resolved on demand', async () => {
    registerDoctype([{ type: 'doctype-display', target: 'Odd Doc', name: 'display', sourceApp: 'crm', order: 0, payload: { label: 'Odd Doc' } }])
    const known = getMeta('Odd Doc')
    answer(boot('v2', 'crm', 'firefox'))
    await checkForChanges()
    expect(getMeta('Odd Doc')).toEqual(known)
  })

  it('waits while a window of a removed app is open', async () => {
    state.windows = [{ id: 'app:crm', surface: { appId: 'crm' } }]
    answer(boot('v3'))
    await checkForChanges()
    expect(docked()).toEqual(['crm'])
    state.windows = []
    await checkForChanges()
    expect(docked()).toEqual([])
  })
})
