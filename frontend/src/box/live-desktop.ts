// Keeps the open desktop up to date: an app installed or removed, on the site or in Harbor, joins or
// leaves the dock and desktop without a reload. The desktop also starts from Box GUI's last copy of
// its data, so the first check runs at once.
import { state } from '@/desktop/state'
import { setCsrf, writeCount } from '@/data/api'
import { initPlacements } from '@/placements'
import { refreshRegistry } from '@/registry'
import { initWallpapers } from '@/wallpapers'
import type { BootData } from '@/types'
import { getChanges } from './session'

const CHECK_EVERY_MS = 10_000

let version = ''
let shown = new Set<string>()
let checking = false

function appNames(boot: BootData): Set<string> {
  const rows = (boot.registry as { contributions?: { type: string; name: string }[] })?.contributions ?? []
  return new Set(rows.filter((row) => row.type === 'app').map((row) => row.name))
}

// The desktop is left alone while a window of an app that is going away is still open.
function hasOpenWindowOfRemovedApp(boot: BootData): boolean {
  const names = appNames(boot)
  const isGone = (appId = '') => shown.has(appId) && !names.has(appId)
  return state.windows.some((win) => isGone((win.surface as { appId?: string }).appId))
}

function remember(boot: BootData): void {
  version = boot.box_version ?? ''
  shown = appNames(boot)
}

export async function checkForChanges(): Promise<void> {
  if (checking || document.hidden) return
  checking = true
  const writes = writeCount()
  try {
    const { csrf_token, boot } = await getChanges(version)
    setCsrf(csrf_token)
    // An icon moved meanwhile: this answer may predate it, so the next check decides.
    if (!boot || writes !== writeCount() || hasOpenWindowOfRemovedApp(boot)) return
    refreshRegistry(boot)
    initPlacements(boot)
    initWallpapers(boot)
    remember(boot)
  } catch {
    // Box GUI or the site is restarting; the next check catches up.
  } finally {
    checking = false
  }
}

export function keepDesktopUpToDate(boot: BootData): void {
  remember(boot)
  void checkForChanges()
  setInterval(checkForChanges, CHECK_EVERY_MS)
  window.addEventListener('focus', checkForChanges)
  document.addEventListener('visibilitychange', checkForChanges)
}
