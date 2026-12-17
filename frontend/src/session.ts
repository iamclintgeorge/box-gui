// The lock screen's state: locked until the Pilot admin password unlocks the desktop.
import { reactive } from 'vue'
import { api } from './api'
import type { LaunchApp } from './windows'

export const session = reactive({
  checked: false,
  unlocked: false,
  apps: [] as LaunchApp[],
})

export async function checkSession(): Promise<void> {
  const result = await api<{ unlocked: boolean }>('GET', '/api/session')
  session.unlocked = result.unlocked
  session.checked = true
  if (session.unlocked) await loadApps()
}

// Resolves to true when unlocked; a wrong password resolves to false, other failures throw.
export async function unlock(password: string): Promise<boolean> {
  const result = await api<{ unlocked: boolean }>('POST', '/api/session', { password })
  session.unlocked = result.unlocked
  if (session.unlocked) await loadApps()
  return session.unlocked
}

export async function lock(): Promise<void> {
  await api('DELETE', '/api/session', {})
  session.unlocked = false
}

async function loadApps(): Promise<void> {
  session.apps = await api<LaunchApp[]>('GET', '/api/apps')
}
