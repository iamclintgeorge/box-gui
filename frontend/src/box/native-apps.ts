// Programs such as Firefox that open as real windows above the desktop, drawn by the box's compositor.
// Box GUI has no window for them: it asks Harbor to open one, shows which are running, and hides them
// when the user turns to one of the desktop's own windows, which they would cover.
import { reactive, watch } from 'vue'
import { notify } from '@/data/notify'
import { geoMap } from '@/desktop/geometry'
import { state } from '@/desktop/state'
import { getNativeApps, hideNativeApps, openNativeApp } from './session'

const PREFIX = 'box-native-'
const CHECK_EVERY_MS = 5_000

const native = reactive({ running: new Set<string>(), inFront: false })

export const isNativeApp = (appId: string): boolean => appId.startsWith(PREFIX)
export const isNativeRunning = (appId: string): boolean => native.running.has(appId)

// Opens the app, or brings its window to the front. False when the desktop itself has to open it.
export function openedNatively(appId: string): boolean {
  if (!isNativeApp(appId)) return false
  native.running.add(appId)
  native.inFront = true
  openNativeApp(appId.slice(PREFIX.length)).catch((error: Error) => {
    native.running.delete(appId)
    notify(error.message)
  })
  return true
}

async function checkRunning(): Promise<void> {
  const apps = await getNativeApps().catch(() => null)
  if (!apps) return
  native.running = new Set(apps.filter((app) => app.running).map((app) => PREFIX + app.name))
  if (!native.running.size) native.inFront = false
}

export function watchNativeApps(): void {
  void checkRunning()
  setInterval(() => native.running.size && checkRunning(), CHECK_EVERY_MS)
  // Focusing a window raises it, so this also sees a click on the window that was already active.
  watch(
    () => [state.activeId, state.activeId ? geoMap.value[state.activeId]?.z : 0],
    () => {
      if (!state.activeId || !native.inFront) return
      native.inFront = false
      hideNativeApps().catch(() => {})
    },
  )
}
