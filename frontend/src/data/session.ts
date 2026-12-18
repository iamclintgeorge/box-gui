// Session-level exits from the desktop. In Box GUI the desktop's own session is the lock screen's
// (src/box/session.ts): logging out locks the screen, and a site session the server dropped sends
// the page back through the lock check rather than to a site's login page.
import { lock } from '@/box/session'

export async function logout(): Promise<void> {
  await lock()
}

// Involuntary exit: requests started failing as Guest. Reload once: Box GUI either still holds the
// sessions (and the desktop comes back) or shows the lock screen. Guarded so a burst of failing
// requests reloads once.
let leaving = false
export function redirectToLogin(): void {
  if (leaving) return
  leaving = true
  window.location.reload()
}
