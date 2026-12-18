// A framed page keeps its own keys and pointer, so the desktop's shortcuts, the app switcher and the
// hidden dock would stop working while one is in front. This repeats them on the desktop. Only a page
// of the desktop's own origin (the site's apps) allows it; Pilot and Harbor are on other names.

export function shareInput(frame: HTMLIFrameElement): void {
  const inner = sameOriginWindow(frame)
  if (!inner) return
  for (const type of ['keydown', 'keyup'] as const) inner.addEventListener(type, (e) => repeatKey(e))
  inner.addEventListener('pointermove', (e) => repeatMove(frame, e))
}

function sameOriginWindow(frame: HTMLIFrameElement): Window | null {
  try {
    void frame.contentWindow!.document
    return frame.contentWindow
  } catch {
    return null
  }
}

// The page comes first: a key it handled, or a plain key (typing), never reaches the desktop. Letting
// go of Alt is sent too, because that is what ends the app switcher.
function repeatKey(e: KeyboardEvent): void {
  const isShortcut = e.altKey || e.metaKey || e.ctrlKey || e.key === 'Alt' || /^F\d+$/.test(e.key)
  if (!isShortcut || e.defaultPrevented) return
  const copy = new KeyboardEvent(e.type, { key: e.key, code: e.code, altKey: e.altKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, cancelable: true })
  window.dispatchEvent(copy)
  if (copy.defaultPrevented) e.preventDefault()
}

function repeatMove(frame: HTMLIFrameElement, e: PointerEvent): void {
  const { left, top } = frame.getBoundingClientRect()
  window.dispatchEvent(new PointerEvent('pointermove', { clientX: e.clientX + left, clientY: e.clientY + top, buttons: e.buttons }))
}
