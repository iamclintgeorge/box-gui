// Starting the desktop over. The box's own screen has no reload button and no address bar, so a page
// that fails to load would stay until someone restarts the box. Every reload goes through here.
const ASK_EVERY_MS = 1_000
const ANSWER_WITHIN_MS = 5_000

let reloading = false
// The unsaved-changes prompt stays quiet then: cancelling it would keep a desktop that no longer works.
export const isReloading = (): boolean => reloading

// Load the page again, or `path`, once Box GUI answers (it may be restarting).
export async function reloadPage(path?: string): Promise<void> {
  if (reloading) return
  reloading = true
  while (!(await isServerUp())) await new Promise((resolve) => setTimeout(resolve, ASK_EVERY_MS))
  // A page in a window may ask to stay too; without its frame it can't.
  document.querySelectorAll('iframe').forEach((frame) => frame.remove())
  if (path) window.location.assign(path)
  else window.location.reload()
}

async function isServerUp(): Promise<boolean> {
  try {
    return (await fetch('/box-api/session', { signal: AbortSignal.timeout(ANSWER_WITHIN_MS) })).ok
  } catch {
    return false
  }
}
