// Programs that open above the desktop, as windows of the box's compositor.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { nextTick } from 'vue'

vi.mock('@/box/session', () => ({ getNativeApps: vi.fn(), openNativeApp: vi.fn(), hideNativeApps: vi.fn() }))

import { getNativeApps, hideNativeApps, openNativeApp } from '@/box/session'
import { isNativeRunning, openedNatively, watchNativeApps } from '@/box/native-apps'
import { openApp, activateWin } from '@/desktop/windows'
import { state } from '@/desktop/state'

const FIREFOX = 'box-native-firefox'

describe('native apps', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    state.windows = []
    state.activeId = null
    getNativeApps.mockResolvedValue([])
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
})
