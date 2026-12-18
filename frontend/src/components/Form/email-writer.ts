// Connects the Email pane with the one email window the desktop hosts, which loads when first needed.
import { ref } from 'vue'

export const emailWriterNeeded = ref(false)
const listeners = new Set<() => void>()
export function onEmailSent(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
export const emailSent = (): void => listeners.forEach((listener) => listener())
