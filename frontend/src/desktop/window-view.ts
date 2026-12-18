// How a window is named and drawn as a small tile: in the app switcher, the overview and snap assist.
import { useRegistry } from '@/registry'
import { recordObj, fieldMetaFor } from '@/data/records'
import { plainText } from '@/data/plain-text'
import { isBuiltin, isFinderWindow, systemWindowTitle, windowRole } from '@/surface'
import type { OsWindow } from '@/types'

export interface WindowView { id: string; title: string; detail: string; logo?: string; icon?: string }

export function windowView(win: OsWindow): WindowView {
  const surface = win.surface as { appId?: string; view?: string }
  const app = useRegistry().app(surface.appId ?? '')
  const role = windowRole(win.id)
  if (role === 'system') {
    const title = systemWindowTitle('system', surface.view, app?.name ?? '') ?? ''
    return { id: win.id, title, detail: title, icon: isFinderWindow(win) ? 'lucide-layout-grid' : 'lucide-settings' }
  }
  const title = app?.name ?? ''
  return { id: win.id, title, detail: role === 'settings' ? `${title} settings` : contentName(win) || title, logo: app?.logo, icon: app?.logo ? undefined : 'lucide-app-window' }
}

// What the window is showing: a record's title or a list's doctype.
function contentName(win: OsWindow): string {
  const s = win.surface
  if (!isBuiltin(s) || !s.doctype) return ''
  if (s.view !== 'form' || !s.recordName) return s.doctype
  if (s.recordName === 'new') return `New ${s.doctype}`
  const record = recordObj(s.doctype, s.recordName)
  const title = fieldMetaFor(s.doctype).data?.title_field
  return plainText((title && record?.[title]) || s.recordName)
}
