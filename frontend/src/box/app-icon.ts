// The icons the user gives apps ("Set App Icon…" on an icon's right-click menu). Box GUI keeps them
// and puts them in the boot data, so everything that draws an app's logo shows them.
import { ref } from 'vue'
import { callPost } from '@/data/api'
import { patchApp, useRegistry } from '@/registry'
import type { SurfaceRef } from '@/types'

// The app whose icon is being chosen, or null when the dialog is closed.
export const iconDialogApp = ref<string | null>(null)

// Only an icon that shows its app's logo: a doctype, workspace or Settings icon has its own glyph.
export const showsAppLogo = (ref: SurfaceRef): boolean =>
  !!ref.app && !ref.doctype && !ref.workspace && ref.view !== 'settings'

export async function setAppIcon(app: string, image: string): Promise<void> {
  const { logo } = await callPost('box_gui.set_app_icon', { app, image })
  const shown = useRegistry().app(app)
  patchApp(app, { logo, customLogo: true, defaultLogo: shown?.customLogo ? shown.defaultLogo : shown?.logo })
}

export async function resetAppIcon(app: string): Promise<void> {
  await callPost('box_gui.set_app_icon', { app })
  patchApp(app, { logo: useRegistry().app(app)?.defaultLogo ?? '', customLogo: false })
}
