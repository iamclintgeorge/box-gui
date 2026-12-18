// Ctrl+S saves the form in the front window. Each form says how while it is shown.
import { state } from './state'

const savers = new Map<string, () => void>()
export function registerSaver(winId: string, save: () => void): () => void {
  savers.set(winId, save)
  return () => { if (savers.get(winId) === save) savers.delete(winId) }
}
export const saveFrontForm = (): void => savers.get(state.activeId ?? '')?.()
