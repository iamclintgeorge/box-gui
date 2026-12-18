// Session-level exits from the desktop. In Box GUI the desktop's own session is the lock screen's
// (src/box/session.ts): logging out locks the screen, and an unlock that ended leads to the lock
// screen rather than to a site's login page.
import { checkUnlocked, lock } from '@/box/session'
import { dirtyWindows } from '@/desktop/working-state'

export async function logout(): Promise<void> {
  if (confirmDiscard('Lock the screen')) await lock()
}

// Asked before the session ends: afterwards the drafts can't be saved anyway.
export function confirmDiscard(action: string): boolean {
  return !dirtyWindows().length || window.confirm(`${action} and discard your unsaved changes?`)
}

// Involuntary exit: a request was refused as signed out. Box GUI renews a site's session by itself,
// so only an ended unlock needs the lock screen; for anything else a reload would change nothing.
export const redirectToLogin = checkUnlocked
