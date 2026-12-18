// Locks the screen when nobody has used the desktop for the time set in Settings ▸ Lock screen.
//
// Pilot's and Harbor's windows are pages on other names, so the desktop can't see anyone working in
// them. That is why a warning covers the screen first: it takes the pointer and the keyboard, so any
// movement reaches the desktop and stops the lock.
import { ref } from 'vue'
import { state } from '@/desktop/state'
import { dirtyWindows } from '@/desktop/working-state'
import { lock } from './session'

const WARNING_SECONDS = 20
const ACTIVITY = ['pointermove', 'pointerdown', 'keydown', 'wheel'] as const

// Seconds left on the warning, or null when there is none.
export const secondsLeft = ref<number | null>(null)
let lastUsed = Date.now()

export function markActive(): void {
  lastUsed = Date.now()
  secondsLeft.value = null
}

// Run once a second. Unsaved changes would be lost, so a form being edited keeps the screen open.
export function checkIdle(now = Date.now()): void {
  const limit = state.preferences.autoLockMinutes * 60_000
  if (!limit || now - lastUsed < limit || dirtyWindows().length) {
    secondsLeft.value = null
    return
  }
  const left = WARNING_SECONDS - Math.floor((now - lastUsed - limit) / 1000)
  secondsLeft.value = Math.max(0, left)
  if (left > 0) return
  lastUsed = now // if locking fails (Box GUI is restarting) it is tried again later
  void lock().catch(() => {})
}

export function startIdleLock(): void {
  for (const type of ACTIVITY) window.addEventListener(type, markActive, { capture: true, passive: true })
  setInterval(checkIdle, 1000)
}
