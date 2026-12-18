// The user's desktop preferences that are plain values, saved with the rest of the desktop
// (persistence.ts). Adding one takes a default here and a control in Settings.
import { state } from './state'
import type { Preferences } from './types'

export const DEFAULT_PREFERENCES: Preferences = {
  autoLockMinutes: 30,
  doNotDisturb: false,
}

export function setPreference<K extends keyof Preferences>(name: K, value: Preferences[K]): void {
  state.preferences[name] = value
}

// Saved values over the defaults, ignoring names and types this version doesn't know.
export function readPreferences(saved: unknown): Preferences {
  const held = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>
  const known = Object.entries(DEFAULT_PREFERENCES).map(([name, value]) => [name, typeof held[name] === typeof value ? held[name] : value])
  return Object.fromEntries(known) as unknown as Preferences
}
