// The box's own desktop parts: the idle lock, the notifications feed, the month calendar, and reading
// saved preferences.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../src/box/session', () => ({ boxApi: vi.fn(), lock: vi.fn(() => Promise.resolve()) }))
vi.mock('../src/data/api', async (real) => ({ ...(await real()), call: vi.fn(), callPost: vi.fn(() => Promise.resolve()) }))

import { state } from '../src/desktop/state'
import { DEFAULT_PREFERENCES, readPreferences } from '../src/desktop/preferences'
import { boxApi, lock } from '../src/box/session'
import { call, callPost } from '../src/data/api'
import { setNotifier } from '../src/data/notify'
import { checkIdle, markActive, secondsLeft } from '../src/box/idle-lock'
import { agoText, loadNotifications, markAllRead, notifications, unreadCount, unreadFor } from '../src/box/notifications'
import { monthDays } from '../src/box/month'
import { percent, sizeText } from '../src/box/system'

describe('idle lock', () => {
  const MINUTE = 60_000
  beforeEach(() => { lock.mockClear(); state.preferences = { ...DEFAULT_PREFERENCES, autoLockMinutes: 5 }; state.workingState = {}; markActive() })

  it('warns first, and any use stops it', () => {
    const now = Date.now()
    checkIdle(now + 4 * MINUTE)
    expect(secondsLeft.value).toBe(null)
    checkIdle(now + 5 * MINUTE + 5000)
    expect(secondsLeft.value).toBe(15)
    markActive()
    expect(secondsLeft.value).toBe(null)
    expect(lock).not.toHaveBeenCalled()
  })

  it('locks when the warning runs out', () => {
    checkIdle(Date.now() + 5 * MINUTE + 21_000)
    expect(lock).toHaveBeenCalledOnce()
  })

  it('never locks when turned off, or over unsaved changes', () => {
    state.preferences.autoLockMinutes = 0
    checkIdle(Date.now() + 999 * MINUTE)
    state.preferences.autoLockMinutes = 5
    state.workingState = { 'app:x': { 'form:A:1': { persist: 'ephemeral', value: {}, dirty: true } } }
    checkIdle(Date.now() + 999 * MINUTE)
    expect(lock).not.toHaveBeenCalled()
  })
})

describe('notifications', () => {
  const pilot = (name, over = {}) => ({ name, title: 'Backup failed', message: null, severity: 'Error', created_at: '2026-12-18T10:00:00+00:00', is_read: false, ...over })
  const site = (name, over = {}) => ({ name, subject: '<b>Priya</b> mentioned you', type: 'Mention', creation: '2026-12-01 10:00:00.000', read: 0, ...over })
  const answer = (fromPilot, fromSite) => {
    boxApi.mockImplementation(() => (fromPilot ? Promise.resolve(fromPilot) : Promise.reject(new Error('down'))))
    call.mockResolvedValue({ notification_logs: fromSite })
  }
  const said = vi.fn()
  beforeEach(() => { state.preferences = { ...DEFAULT_PREFERENCES }; setNotifier(said); said.mockClear() })
  afterEach(() => setNotifier(() => {}))

  it('joins both feeds, newest first, as plain text', async () => {
    answer([pilot('a')], [site('b')])
    await loadNotifications()
    expect(notifications.value.map((n) => [n.id, n.title])).toEqual([['pilot:a', 'Backup failed'], ['site:b', 'Priya mentioned you']])
    expect([unreadCount.value, unreadFor('box-pilot')]).toEqual([2, 1])
    expect(said).not.toHaveBeenCalled() // the first load is not news
  })

  it('announces only what is new, and nothing while quiet', async () => {
    answer([pilot('a'), pilot('c', { title: 'Site down' })], [site('b')])
    await loadNotifications()
    expect(said).toHaveBeenCalledExactlyOnceWith('Site down')
    state.preferences.doNotDisturb = true
    answer([pilot('d')], [])
    await loadNotifications()
    expect(said).toHaveBeenCalledOnce()
  })

  it('keeps the last answer of a feed that is down', async () => {
    answer(null, [])
    await loadNotifications()
    expect(notifications.value.map((n) => n.id)).toEqual(['pilot:d'])
  })

  it('marks read where the unread ones came from', async () => {
    callPost.mockClear()
    await markAllRead()
    expect(unreadCount.value).toBe(0)
    expect(boxApi).toHaveBeenLastCalledWith('POST', '/notifications/read', {})
    expect(callPost).not.toHaveBeenCalled()
  })

  it('says how long ago', () => {
    const now = new Date('2026-12-18T12:00:00')
    expect(agoText(new Date('2026-12-18T11:59:40'), now)).toBe('now')
    expect(agoText(new Date('2026-12-18T11:30:00'), now)).toMatch(/30/)
    expect(agoText(new Date('2026-12-17T12:00:00'), now)).toBe('yesterday')
  })
})

it('a month is whole weeks around its days', () => {
  const days = monthDays(new Date(2026, 11, 1), new Date(2026, 11, 18), 1) // Monday first
  expect(days.length).toBe(35)
  expect([days[0].date.getDate(), days[0].inMonth, days[1].date.getDate()]).toEqual([30, false, 1])
  expect(days.filter((day) => day.isToday).map((day) => day.date.getDate())).toEqual([18])
})

it('sizes read in the unit that fits', () => {
  expect([sizeText(512), sizeText(5.2e9), sizeText(512e9), sizeText(null)]).toEqual(['512 B', '4.8 GB', '477 GB', '0 B'])
  expect(percent({ used: 1, total: 4 })).toBe(25)
  expect(percent({ used: null, total: null })).toBe(0)
})

it('saved preferences fall back to the defaults when missing or of the wrong type', () => {
  expect(readPreferences({ autoLockMinutes: 5, doNotDisturb: 'yes', old: 1 })).toEqual({ ...DEFAULT_PREFERENCES, autoLockMinutes: 5 })
  expect(readPreferences(null)).toEqual(DEFAULT_PREFERENCES)
})
