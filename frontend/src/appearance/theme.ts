// The OS theme: light, dark, or system (follow the OS setting). Saved in localStorage and applied as
// `<html data-theme>`, the attribute frappe-ui's tokens switch on. One module-level singleton, so the
// System menu and Settings ▸ Appearance always agree. (frappe-ui 1.x no longer ships a useTheme.)
import { readonly, ref } from 'vue'
import type { Ref } from 'vue'

export type Theme = 'light' | 'dark' | 'system'

const STORAGE_KEY = 'frappe-os-theme'
const THEMES: Theme[] = ['light', 'dark', 'system']

const currentTheme: Ref<Theme> = ref(readSaved())
const isDark = ref(false)
let watchingSystem = false

function readSaved(): Theme {
  const saved = localStorage.getItem(STORAGE_KEY) as Theme | null
  return saved && THEMES.includes(saved) ? saved : 'system'
}

function prefersDark(): boolean {
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false
}

function apply(): void {
  const dark = currentTheme.value === 'dark' || (currentTheme.value === 'system' && prefersDark())
  isDark.value = dark
  document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light')
}

function setTheme(theme: string): void {
  if (!THEMES.includes(theme as Theme)) return
  currentTheme.value = theme as Theme
  localStorage.setItem(STORAGE_KEY, theme)
  apply()
}

// The first call applies the saved theme and starts following the OS setting for "system".
export function useTheme(): { currentTheme: Ref<Theme>; isDark: Readonly<Ref<boolean>>; setTheme: (theme: string) => void } {
  if (!watchingSystem) {
    watchingSystem = true
    window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener('change', apply)
    apply()
  }
  return { currentTheme, isDark: readonly(isDark), setTheme }
}
