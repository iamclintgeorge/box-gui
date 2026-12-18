// Programs such as Firefox that open as real windows above the desktop, drawn by the box's compositor.
// Box GUI has no window for them: it asks Harbor to open one, shows which are running, and hides them
// when the user turns to one of the desktop's own windows, which they would cover.
import { reactive, watch } from 'vue'
import { notify } from '@/data/notify'
import { geoMap } from '@/desktop/geometry'
import { state } from '@/desktop/state'
import { markActive, secondsLeft } from './idle-lock'
import { getNativeApps, hideNativeApps, openNativeApp } from './session'

const PREFIX = 'box-native-'
const CHECK_EVERY_MS = 5_000

// Counts opened apps and finished openings: a check that overlaps one may predate it.
let openings = 0
const native = reactive({ running: new Set<string>(), front: '' })

export const isNativeApp = (appId: string): boolean => appId.startsWith(PREFIX)
export const isNativeRunning = (appId: string): boolean => native.running.has(appId)

// Opens the app, or brings its window to the front. False when the desktop itself has to open it.
export function openedNatively(appId: string): boolean {
  if (!isNativeApp(appId)) return false
  native.running.add(appId)
  native.front = appId
  openings += 1
  openNativeApp(appId.slice(PREFIX.length))
    .catch((error: Error) => {
      native.running.delete(appId)
      native.front = ''
      notify(error.message)
    })
    .finally(() => (openings += 1))
  return true
}

async function checkRunning(): Promise<void> {
  const before = openings
  const found = await getNativeApps().catch(() => null)
  if (!found || before !== openings) return
  native.running = new Set(found.apps.filter((app) => app.running).map((app) => PREFIX + app.name))
  if (!native.running.has(native.front)) native.front = ''
  // The desktop doesn't see the mouse and keyboard in these windows, so the idle lock needs telling.
  if (native.running.size && found.in_use) markActive()
}

function hideAll(): void {
  hideNativeApps().catch(() => {})
}

// Focusing a window raises it, so this also sees a click on the window that was already active.
function stepAsideForWindows(): void {
  watch(
    () => [state.activeId, state.activeId ? geoMap.value[state.activeId]?.z : 0],
    () => {
      if (!state.activeId || !native.front) return
      native.front = ''
      hideAll()
    },
  )
}

// The idle warning is part of the desktop, so it would be behind the app's window.
function stepAsideForIdleWarning(): void {
  watch(
    () => secondsLeft.value !== null,
    (isWarning) => {
      if (!native.front) return
      if (isWarning) hideAll()
      else openedNatively(native.front)
    },
  )
}

export function watchNativeApps(): void {
  void checkRunning()
  setInterval(() => native.running.size && checkRunning(), CHECK_EVERY_MS)
  stepAsideForWindows()
  stepAsideForIdleWarning()
}
