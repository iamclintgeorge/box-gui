// The box's screen can't be reloaded by hand, so an ended unlock must lead to the lock screen by itself.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const reply = (status, payload) => ({ ok: status < 400, status, json: async () => payload })
const LOCKED = reply(401, { error: { code: 'locked', message: 'Unlock' } })
const session = (unlocked) => reply(200, { data: { unlocked } })

let box, reload
beforeEach(async () => {
  vi.resetModules() // a page reloads once, so each test starts as a new page
  vi.useFakeTimers()
  vi.stubGlobal('fetch', vi.fn())
  reload = vi.fn()
  vi.stubGlobal('location', { reload, assign: vi.fn() })
  box = { ...(await import('@/box/session')), ...(await import('@/box/reload')) }
})
afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  document.body.innerHTML = ''
})

describe('an ended unlock', () => {
  it('reloads to the lock screen from the regular check', async () => {
    fetch.mockResolvedValueOnce(LOCKED).mockResolvedValue(session(false))
    await expect(box.getChanges('v1')).rejects.toThrow('Unlock')
    await vi.advanceTimersByTimeAsync(0)
    expect(reload).toHaveBeenCalledOnce()
  })

  it('is told apart from a wrong password, which is a 401 too', async () => {
    fetch.mockResolvedValue(reply(401, { error: { code: 'invalid_credentials', message: 'Incorrect password.' } }))
    await expect(box.unlock('x')).rejects.toThrow('Incorrect password.')
    expect(box.isReloading()).toBe(false)
  })

  it('is the only reason checkUnlocked reloads', async () => {
    fetch.mockResolvedValue(session(true))
    await box.checkUnlocked()
    fetch.mockRejectedValue(new TypeError('Failed to fetch'))
    await box.checkUnlocked()
    expect(box.isReloading()).toBe(false)
    fetch.mockResolvedValue(session(false))
    await box.checkUnlocked()
    expect(reload).toHaveBeenCalledOnce()
  })
})

describe('reloadPage', () => {
  it('waits until Box GUI answers, and takes away frames that could ask to stay', async () => {
    document.body.innerHTML = '<iframe></iframe>'
    fetch.mockRejectedValue(new TypeError('Failed to fetch'))
    void box.reloadPage()
    await vi.advanceTimersByTimeAsync(5_000)
    expect(reload).not.toHaveBeenCalled()
    fetch.mockResolvedValue(session(false))
    await vi.advanceTimersByTimeAsync(1_000)
    expect(reload).toHaveBeenCalledOnce()
    expect(document.querySelector('iframe')).toBeNull()
  })
})
