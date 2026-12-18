// Minimal Frappe data layer for Frappe OS (ported from the /x shell's api.js).
// Reads go through whitelisted GET calls (no CSRF needed); writes use the REST
// resource API with the CSRF token from boot.
import type { ListFilters, FrappeDoc, GetListOptions, OsRegistryData, DoctypeMetaPayload, DeskCard } from '@/types'
import { isSessionExpired, onSessionExpired } from './session-expiry'

// The server seeds the CSRF token onto the global as a fallback for direct page loads.
declare global {
  interface Window {
    csrf_token?: string
  }
}

// The Frappe JSON envelope. `message`/`data` carry the method- or doctype-specific
// payload (genuinely dynamic, hence `any`); the rest surface server-side errors.
interface FrappeResponse {
  message?: any
  data?: any
  exception?: string
  _server_messages?: string
  // Set by the server when the session is no longer valid (see session-expiry.ts). Read here so
  // `parse` can tell a lost session apart from an ordinary error and hand off to the login redirect.
  exc_type?: string
  session_expired?: number
}

// A failed HTTP response, carrying the status so callers can branch on it — an auth failure (401/
// 403) versus a plain network error (no `status`, e.g. no bench behind Vite). The boot sequence
// uses this to redirect a logged-out dev load to /login (main.ts); other callers just read .message.
export class ApiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message)
    this.name = 'ApiError'
  }
}

let csrfToken = ''
export function setCsrf(token: string): void {
  if (!token) return
  csrfToken = token
  // The form and upload components of frappe-ui and @framework/ui read the token from the page.
  ;(globalThis as { csrf_token?: string }).csrf_token = token
}
function getCsrf(): string {
  if (csrfToken) return csrfToken
  const injected = window.csrf_token
  return injected && !injected.includes('{{') ? injected : ''
}

async function parse(res: Response): Promise<FrappeResponse> {
  const data: FrappeResponse = await res.json().catch(() => ({}))
  if (!res.ok) {
    // A dropped session (expiry, or a logout in another tab) surfaces on every request from here on.
    // Catch it at this one choke point — every read and write funnels through parse — and leave for
    // the login page. Still throw, so the caller's promise rejects rather than proceeding on Guest data.
    if (isSessionExpired({ status: res.status, exc_type: data.exc_type, session_expired: data.session_expired })) {
      onSessionExpired()
    }
    const msg = data.exception || (data._server_messages ?? res.statusText)
    throw new ApiError(typeof msg === 'string' ? msg : JSON.stringify(msg), res.status)
  }
  return data
}

// Whitelisted method call over GET (reads only). The payload shape is method-specific,
// so callers narrow the `any`.
export async function call(method: string, params: Record<string, unknown> = {}): Promise<any> {
  const qs = new URLSearchParams()
  for (const [k, v] of Object.entries(params)) {
    qs.set(k, typeof v === 'string' ? v : JSON.stringify(v))
  }
  const res = await fetch(`/api/method/${method}?${qs.toString()}`, {
    headers: { Accept: 'application/json' },
  })
  return (await parse(res)).message
}

// A method that answers beside `message` (Desk's `docinfo`).
export async function callFor(key: string, method: string, params: Record<string, string>): Promise<any> {
  const res = await fetch(`/api/method/${method}?${new URLSearchParams(params)}`, { headers: { Accept: 'application/json' } })
  return (await parse(res) as Record<string, unknown>)[key]
}

// Whitelisted method call over POST (writes) — CSRF-signed like the REST writes. Used by the
// placement write seam (ADR-0023) where the GET `call` won't do for a mutating method.
let posts = 0
// How many writes were sent so far: a read that a write overtook may be out of date.
export const writeCount = (): number => posts

export async function callPost(method: string, params: Record<string, unknown> = {}): Promise<any> {
  posts += 1
  const res = await fetch(`/api/method/${method}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Frappe-CSRF-Token': getCsrf(),
    },
    body: JSON.stringify(params),
  })
  return (await parse(res)).message
}

export async function getList(
  doctype: string,
  { fields, limit = 50, start = 0, order_by = 'modified desc', filters }: GetListOptions = {},
): Promise<FrappeDoc[]> {
  return call('frappe.client.get_list', {
    doctype,
    fields: fields || ['name'],
    limit_page_length: limit,
    limit_start: start,
    order_by,
    ...(filters ? { filters } : {}),
  })
}

export async function getDoc(doctype: string, name: string): Promise<FrappeDoc> {
  const res = await fetch(`/api/resource/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`, {
    headers: { Accept: 'application/json' },
  })
  return (await parse(res)).data
}

export async function saveDoc(
  doctype: string,
  name: string,
  changes: Record<string, unknown>,
): Promise<FrappeDoc> {
  const res = await fetch(`/api/resource/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Frappe-CSRF-Token': getCsrf(),
    },
    body: JSON.stringify(changes),
  })
  return (await parse(res)).data
}

// Bulk-update a field across many docnames over the standard whitelisted bulk method (reuse over
// a bespoke endpoint) — a write, so POST + CSRF like saveDoc. `changes` is the field→value patch
// applied to every row (action="update"). For a small selection the method runs inline and returns
// the docnames that failed ([] on full success); for 20+ rows it ENQUEUES a background job and
// returns nothing — surfaced here as `null` (nothing applied yet), which records.ts branches on so
// it never mistakes the enqueued path for instant success. `undefined` is normalised to `null`.
// `taskId` names the realtime progress channel (`task_progress:{taskId}`) the enqueued job publishes
// on, so the caller can watch for its completion (data/realtime.ts); the backend threads it into
// `frappe.publish_progress`. Omitted for callers that don't track completion.
export async function bulkUpdate(
  doctype: string,
  docnames: string[],
  changes: Record<string, unknown>,
  taskId?: string,
): Promise<string[] | null> {
  const failed = await callPost('frappe.desk.doctype.bulk_update.bulk_update.submit_cancel_or_update_docs', {
    doctype,
    docnames,
    action: 'update',
    data: changes,
    ...(taskId ? { task_id: taskId } : {}),
  })
  return failed ?? null
}

// Delete several records with Desk's own method: up to ten at once, more in the background. Answers the
// names it couldn't delete, or null when it runs in the background.
export async function deleteDocs(doctype: string, names: string[]): Promise<string[] | null> {
  return (await callPost('frappe.desk.reportview.delete_items', { doctype, items: JSON.stringify(names) })) ?? null
}

export async function createDoc(
  doctype: string,
  values: Record<string, unknown>,
): Promise<FrappeDoc> {
  const res = await fetch(`/api/resource/${encodeURIComponent(doctype)}`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
      'X-Frappe-CSRF-Token': getCsrf(),
    },
    body: JSON.stringify(values),
  })
  return (await parse(res)).data
}

// Upload into a folder of the site's files, privately: only people who may see the File can open it.
export async function uploadFile(file: File, folder: string): Promise<FrappeDoc> {
  const form = new FormData()
  form.append('file', file, file.name)
  form.append('folder', folder)
  form.append('is_private', '1')
  const res = await fetch('/api/method/upload_file', {
    method: 'POST',
    headers: { Accept: 'application/json', 'X-Frappe-CSRF-Token': getCsrf() },
    body: form,
  })
  return (await parse(res)).message
}

export async function deleteDoc(doctype: string, name: string): Promise<void> {
  const res = await fetch(`/api/resource/${encodeURIComponent(doctype)}/${encodeURIComponent(name)}`, {
    method: 'DELETE',
    headers: { Accept: 'application/json', 'X-Frappe-CSRF-Token': getCsrf() },
  })
  await parse(res)
}

// The live, permission-checked doctype meta (ADR-0028): lean field descriptors grouped by Section
// Break, the indicator spec, create/write permissions, the `os/` manifest, and the doctype's
// scoped contributions. See DoctypeMetaPayload for the casing boundary this response straddles.
export async function getDoctypeMeta(doctype: string): Promise<DoctypeMetaPayload> {
  return call('box_gui.get_doctype_meta', { doctype })
}

// The `{schemaVersion, contributions}` registry envelope for ONE uncurated doctype, resolved on
// demand so a deep link to any DocType opens its list (the boot registry only ships the curated
// set). Same envelope get_registry emits, so the caller unwraps both through one tolerant parser
// (asServerRegistry, ADR-0008). Null when the doctype is missing or the user may not read it — the
// caller then falls back to the app's default window.
export async function resolveDoctype(doctype: string): Promise<OsRegistryData | null> {
  return call('box_gui.resolve_doctype', { doctype })
}

// A Desk Number Card's value, computed by Desk's own `get_result`, so it matches Desk (ADR-0043).
export async function numberCardValue(card: Omit<DeskCard, 'name' | 'label' | 'filters'> & { filters: DeskCard['filters'] | ListFilters }): Promise<number> {
  return call('frappe.desk.doctype.number_card.number_card.get_result', {
    doc: {
      document_type: card.doctype,
      function: card.function,
      aggregate_function_based_on: card.aggregateField,
      parent_document_type: card.parentDoctype,
    },
    filters: card.filters,
  })
}

// Live count of a doctype's rows (list and sidebar counts), or a sum of `fieldname` when given:
// the same question a Number Card asks, so the same permission rules apply.
export async function cardValue(
  doctype: string,
  filters?: ListFilters,
  fieldname?: string,
): Promise<number> {
  return numberCardValue({
    doctype,
    function: fieldname ? 'Sum' : 'Count',
    aggregateField: fieldname ?? null,
    parentDoctype: null,
    filters: filters ?? [],
  })
}
