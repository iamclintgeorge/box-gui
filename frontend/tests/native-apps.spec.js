// Programs that open above the desktop, as windows of the box's compositor.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { nextTick } from 'vue'

vi.mock('@/box/session', () => ({ getNativeApps: vi.fn(), openNativeApp: vi.fn(), hideNativeApps: vi.fn(), lock: vi.fn(async () => {}) }))

import { getNativeApps, hideNativeApps, openNativeApp } from '@/box/session'
import { isNativeRunning, openedNatively, watchNativeApps } from '@/box/native-apps'
import { checkIdle, markActive, secondsLeft } from '@/box/idle-lock'
import { openApp, activateWin } from '@/desktop/windows'
import { state } from '@/desktop/state'

const FIREFOX = 'box-native-firefox'

describe('native apps', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    state.windows = []
    state.activeId = null
    getNativeApps.mockResolvedValue({ apps: [], in_use: false })
    openNativeApp.mockReset().mockResolvedValue({})
    hideNativeApps.mockReset().mockResolvedValue([])
  })

  it('opens through Harbor, without a window of the desktop', () => {
    openApp(FIREFOX)
    expect(openNativeApp).toHaveBeenCalledWith('firefox')
    expect(state.windows).toEqual([])
    expect(isNativeRunning(FIREFOX)).toBe(true)
    expect(openedNatively('crm')).toBe(false)
  })

  it('stops showing an app as running once it has closed', async () => {
    watchNativeApps()
    openApp(FIREFOX)
    await vi.advanceTimersByTimeAsync(5000)
    expect(isNativeRunning(FIREFOX)).toBe(false)
  })

  it('steps aside once when the user turns to a window of the desktop', async () => {
    watchNativeApps()
    state.windows = [{ id: 'app:crm', surface: { appId: 'crm' } }]
    openApp(FIREFOX)
    activateWin('app:crm')
    await nextTick()
    activateWin('app:crm')
    await nextTick()
    expect(hideNativeApps).toHaveBeenCalled()
  })

  it('keeps the screen unlocked while an app is in use, and shows the warning once it is not', async () => {
    state.preferences.autoLockMinutes = 5
    markActive()
    watchNativeApps()
    getNativeApps.mockResolvedValue({ apps: [{ name: 'firefox', title: 'Firefox', running: true }], in_use: true })
    openApp(FIREFOX)
    await vi.advanceTimersByTimeAsync(6 * 60_000)
    checkIdle()
    expect(secondsLeft.value).toBe(null)

    getNativeApps.mockResolvedValue({ apps: [{ name: 'firefox', title: 'Firefox', running: true }], in_use: false })
    await vi.advanceTimersByTimeAsync(5 * 60_000 + 2_000)
    checkIdle()
    await nextTick()
    expect(secondsLeft.value).toBeGreaterThan(0)
    expect(hideNativeApps).toHaveBeenCalled()

    openNativeApp.mockClear()
    markActive()
    await nextTick()
    expect(openNativeApp).toHaveBeenCalledWith('firefox')
  })
})
