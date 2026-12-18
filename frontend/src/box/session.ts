import type { BootData } from '@/types'
import { reloadPage } from './reload'

// A request that never ends would stop the checks that keep the desktop alive.
const TIMEOUT_MS = 60_000

// Box GUI's lock screen session, separate from any site's: Box GUI's own service (/box-api) checks
// the Pilot admin password and, while unlocked, holds the sessions the desktop's windows use.
export async function boxApi<T>(method: string, path: string, body?: unknown, timeout = TIMEOUT_MS): Promise<T> {
  const response = await fetch(`/box-api${path}`, {
    method,
    headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(timeout),
  }).catch(() => {
    throw new Error("Couldn't reach Frappe Box. Try again.")
  })
  const payload = await response.json().catch(() => ({}))
  // The unlock ended (it expired, Box GUI restarted, or Pilot signed out): back to the lock screen.
  if (payload.error?.code === 'locked') void reloadPage()
  if (!response.ok) throw new Error(payload.error?.message ?? 'Something went wrong.')
  return payload.data as T
}

export async function isUnlocked(): Promise<boolean> {
  return (await boxApi<{ unlocked: boolean }>('GET', '/session')).unlocked
}

// Shows the lock screen if the unlock ended. Called when a request or a framed page may have been
// refused for that reason; with Box GUI out of reach it does nothing, and the next check decides.
export async function checkUnlocked(): Promise<void> {
  if (!(await isUnlocked().catch(() => true))) await reloadPage()
}

export interface UnlockResult {
  unlocked: boolean
  two_factor_required: boolean
}

// A wrong password or code throws, with the message to show.
export const unlock = (password: string, otp = ''): Promise<UnlockResult> =>
  boxApi('POST', '/session', { password, otp })

// Locking signs out of every service the desktop held a session for, then shows the lock screen.
export async function lock(): Promise<void> {
  await boxApi('DELETE', '/session', {})
  await reloadPage()
}

export interface BoxSettings {
  default_site: string
  sites: { name: string }[]
}

export const getSettings = (): Promise<BoxSettings> => boxApi('GET', '/settings')
export const setDefaultSite = (site: string): Promise<BoxSettings> => boxApi('PUT', '/settings', { default_site: site })

// The desktop's data when it differs from `version`, with the site session's current write token.
export const getChanges = (version: string): Promise<{ csrf_token: string; boot: BootData | null }> =>
  boxApi('GET', `/changes?version=${version}`)

// Box GUI, Pilot and Harbor; null for one that doesn't answer.
export const getVersions = (): Promise<{ name: string; version: string | null }[]> => boxApi('GET', '/versions')

export interface NativeApp {
  name: string
  title: string
  running: boolean
}

// Programs that open above the desktop, as windows of their own.
// `in_use`: somebody touched the screen's mouse or keyboard just now, or a video is playing.
export const getNativeApps = (): Promise<{ apps: NativeApp[]; in_use: boolean }> => boxApi('GET', '/native-apps')
export const openNativeApp = (name: string): Promise<unknown> => boxApi('POST', `/native-apps/${name}/open`, {})
export const hideNativeApps = (): Promise<unknown> => boxApi('POST', '/native-apps/hide', {})
