// The dock's app icons: a lucide glyph on a rounded gradient tile, one look per kind of app.
export interface AppIcon {
  glyph: string
  background: string
}

const ICONS: Record<string, AppIcon> = {
  pilot: { glyph: 'lucide-server', background: 'linear-gradient(160deg, #6d6cf0 0%, #4338ca 100%)' },
  harbor: { glyph: 'lucide-ship', background: 'linear-gradient(160deg, #2dd4bf 0%, #0f766e 100%)' },
  site: { glyph: 'lucide-globe', background: 'linear-gradient(160deg, #38bdf8 0%, #0369a1 100%)' },
}

const FALLBACK: AppIcon = { glyph: 'lucide-app-window', background: 'linear-gradient(160deg, #9ca3af 0%, #4b5563 100%)' }

export function iconFor(kind: string): AppIcon {
  return ICONS[kind] ?? FALLBACK
}

// The desktop ground: the original Frappe OS "Duotone" wallpaper.
export const WALLPAPER = 'radial-gradient(150% 130% at 12% -10%, #5b54e6 0%, #2c3a9e 42%, #0f7d78 100%)'
