// One feed of what needs the user's attention: Pilot's notifications about the box (failed backups,
// sites that stopped answering) and the site's own (mentions, assignments), newest first.
import { computed, reactive } from 'vue'
import { call, callPost } from '@/data/api'
import { notify } from '@/data/notify'
import { appForDoctype } from '@/registry'
import { state } from '@/desktop/state'
import { openApp, openRecordGlobal } from '@/desktop/windows'
import { boxApi } from './session'

const CHECK_EVERY_MS = 60_000
const SITE_LOGS = 'frappe.desk.doctype.notification_log.notification_log'

export interface BoxNotification {
  id: string
  name: string
  source: 'pilot' | 'site'
  title: string
  message: string
  at: Date
  unread: boolean
  isProblem: boolean
  app: string // whose dock icon carries the badge
  record?: { doctype: string; name: string }
}
interface PilotRow { name: string; title: string; message: string | null; severity: string; created_at: string; is_read: boolean }
interface SiteRow { name: string; subject: string; type: string; document_type?: string; document_name?: string; creation: string; read: number }

const store = reactive<{ items: BoxNotification[] }>({ items: [] })
let seen: Set<string> | null = null // null until the first load, which never pops anything up

export const notifications = computed(() => store.items)
export const unreadCount = computed(() => store.items.filter((item) => item.unread).length)
export const unreadFor = (app: string): number => store.items.filter((item) => item.unread && item.app === app).length

export async function loadNotifications(): Promise<void> {
  const [pilot, site] = await Promise.all([
    boxApi<PilotRow[]>('GET', '/notifications').then((rows) => rows.map(fromPilot), () => null),
    call(`${SITE_LOGS}.get_notification_logs`, { limit: 30 }).then((data) => ((data?.notification_logs ?? []) as SiteRow[]).map(fromSite), () => null),
  ])
  // A source that didn't answer keeps what it last said.
  const kept = (source: string) => store.items.filter((item) => item.source === source)
  store.items = [...(pilot ?? kept('pilot')), ...(site ?? kept('site'))].sort((a, b) => b.at.getTime() - a.at.getTime())
  announceNew()
}

function announceNew(): void {
  const fresh = seen ? store.items.filter((item) => item.unread && !seen!.has(item.id)) : []
  seen = new Set([...(seen ?? []), ...store.items.map((item) => item.id)])
  if (state.preferences.doNotDisturb || !fresh.length) return
  notify(fresh.length === 1 ? fresh[0].title : `${fresh.length} new notifications`)
}

export function openNotification(item: BoxNotification): void {
  if (item.unread) void markRead(item)
  if (item.record) openRecordGlobal(item.record.doctype, item.record.name)
  else if (item.source === 'pilot') openApp(item.app)
}

export async function markRead(item: BoxNotification): Promise<void> {
  item.unread = false
  if (item.source === 'pilot') await boxApi('POST', '/notifications/read', { name: item.name }).catch(() => {})
  else await callPost(`${SITE_LOGS}.mark_as_read`, { docname: item.name }).catch(() => {})
}

export async function markAllRead(): Promise<void> {
  const sources = new Set(store.items.filter((item) => item.unread).map((item) => item.source))
  store.items.forEach((item) => { item.unread = false })
  if (sources.has('pilot')) await boxApi('POST', '/notifications/read', {}).catch(() => {})
  if (sources.has('site')) await callPost(`${SITE_LOGS}.mark_all_as_read`).catch(() => {})
}

export function watchNotifications(): void {
  void loadNotifications()
  setInterval(() => { if (!document.hidden) void loadNotifications() }, CHECK_EVERY_MS)
}

function fromPilot(row: PilotRow): BoxNotification {
  return {
    id: `pilot:${row.name}`, name: row.name, source: 'pilot', title: row.title, message: row.message ?? '',
    at: new Date(row.created_at), unread: !row.is_read, isProblem: row.severity !== 'Info', app: 'box-pilot',
  }
}

// A site writes its subjects as HTML, and its times in the box's own time zone without saying so.
function fromSite(row: SiteRow): BoxNotification {
  const record = row.document_type && row.document_name ? { doctype: row.document_type, name: row.document_name } : undefined
  return {
    id: `site:${row.name}`, name: row.name, source: 'site', title: plainText(row.subject), message: row.type ?? '',
    at: new Date(row.creation.replace(' ', 'T')), unread: !row.read, isProblem: false,
    app: record ? appForDoctype(record.doctype) : 'frappe', record,
  }
}

function plainText(html: string): string {
  return new DOMParser().parseFromString(html ?? '', 'text/html').body.textContent?.trim() ?? ''
}

// "now", "5 min ago", "3 hr ago", "yesterday", then the date.
export function agoText(at: Date, now = new Date()): string {
  const minutes = Math.floor((now.getTime() - at.getTime()) / 60_000)
  const format = new Intl.RelativeTimeFormat([], { numeric: 'auto', style: 'short' })
  if (minutes < 1) return 'now'
  if (minutes < 60) return format.format(-minutes, 'minute')
  if (minutes < 24 * 60) return format.format(-Math.floor(minutes / 60), 'hour')
  if (minutes < 7 * 24 * 60) return format.format(-Math.floor(minutes / (24 * 60)), 'day')
  return at.toLocaleDateString([], { day: 'numeric', month: 'short' })
}
