// Curated app registry for the installed apps (frappe, erpnext, crm). Display only: branding.
// Dashboard cards are Desk's Number Cards (ADR-0043); doctype→app ownership and workspace grouping
// ride boot workspace data (ADR-0042).

// App logos use the same source as Desk: each app's `app_logo_url` (hooks.py),
// served by Frappe at a stable absolute path independent of the OS build base.
// `frappe` resolves to the gray "Framework" cube, matching the Desk app grid.
import type { AppDef, Pill } from '@/types'

export const APP: Record<string, AppDef> = {
  frappe: {
    id: 'frappe',
    name: 'Frappe',
    glyph: 'F',
    hex: '#171717',
    logo: '/assets/frappe/images/frappe-framework-logo.svg',
    hasDashboard: true,
    dashTitle: 'Home',
    recentDoctype: 'ToDo',
  },
  crm: {
    id: 'crm',
    name: 'CRM',
    glyph: 'C',
    hex: '#0a9a8d',
    logo: '/assets/crm/images/logo.svg',
    hasDashboard: true,
    dashTitle: 'Overview',
    recentDoctype: 'CRM Lead',
  },
  erpnext: {
    id: 'erpnext',
    name: 'ERPNext',
    glyph: 'E',
    hex: '#5b54e6',
    logo: '/assets/erpnext/images/erpnext-logo.svg',
    hasDashboard: true,
    dashTitle: 'Overview',
    recentDoctype: 'Sales Invoice',
  },
}

export const APP_ORDER = ['frappe', 'crm', 'erpnext']

// `appForDoctype` moved to store/registry.ts (it is a Registry projection over the app
// collection, not raw config). `initials`/`pill` stay here — pure presentation helpers.

export function initials(value?: string | null): string {
  if (!value) return '?'
  const parts = String(value).replace(/^[A-Z]+-/, '').trim().split(/[\s@._-]+/).filter(Boolean)
  if (!parts.length) return String(value).slice(0, 2).toUpperCase()
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase()
  return (parts[0][0] + parts[1][0]).toUpperCase()
}

// Session-identity presentation, driven by the live boot user (state.userName) — never
// demo data. `firstName` is the leading token the greeting addresses; `greeting` drops the
// name entirely when none is known (loading / nameless user) rather than showing a
// placeholder, so the empty case reads as a neutral salutation.
export function firstName(userName?: string | null): string {
  return (userName || '').trim().split(/\s+/)[0] || ''
}

export function greeting(userName?: string | null, hour = new Date().getHours()): string {
  const first = firstName(userName)
  const time = hour < 5 || hour >= 17 ? 'Good evening' : hour < 12 ? 'Good morning' : 'Good afternoon'
  return first ? `${time}, ${first}` : time
}

export function pill(theme?: string): Pill {
  const tone = theme || 'gray'
  return { bg: `var(--surface-${tone}-2)`, fg: `var(--ink-${tone}-7)` }
}
