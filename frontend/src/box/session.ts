import type { BootData } from '@/types'

// Box GUI's lock screen session, separate from any site's: Box GUI's own service (/box-api) checks
// the Pilot admin password and, while unlocked, holds the sessions the desktop's windows use.
async function boxApi<T>(method: string, path: string, body?: unknown): Promise<T> {
  const response = await fetch(`/box-api${path}`, {
    method,
    headers: { Accept: 'application/json', ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const payload = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(payload.error?.message ?? 'Something went wrong.')
  return payload.data as T
}

export async function isUnlocked(): Promise<boolean> {
  return (await boxApi<{ unlocked: boolean }>('GET', '/session')).unlocked
}

// Resolves to true when unlocked; a wrong password resolves to false, other failures throw.
export async function unlock(password: string): Promise<boolean> {
  return (await boxApi<{ unlocked: boolean }>('POST', '/session', { password })).unlocked
}

// Locking signs out of every service the desktop held a session for, then shows the lock screen.
export async function lock(): Promise<void> {
  await boxApi('DELETE', '/session', {})
  window.location.reload()
}

export interface BoxSettings {
  default_site: string
  sites: { name: string; has_frappe_os: boolean }[]
}

export const getSettings = (): Promise<BoxSettings> => boxApi('GET', '/settings')
export const setDefaultSite = (site: string): Promise<BoxSettings> => boxApi('PUT', '/settings', { default_site: site })

// The desktop's data when it differs from `version`, with the site session's current write token.
export const getChanges = (version: string): Promise<{ csrf_token: string; boot: BootData | null }> =>
  boxApi('GET', `/changes?version=${version}`)
