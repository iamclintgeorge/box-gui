// The lines Quick Look shows of a record: what is filled in, as plain text, in the form's order.
import type { FrappeDoc } from '@/types'

interface Field { fieldname: string; label?: string; fieldtype: string }
const SKIPPED = new Set(['Password', 'Code', 'JSON', 'Signature', 'Geolocation'])
const MOST_ROWS = 14

export function previewRows(doc: FrappeDoc, fields: Field[], titleField: string): { label: string; value: string }[] {
  return fields
    .filter((field) => field.label && field.fieldname !== titleField && !SKIPPED.has(field.fieldtype))
    .map((field) => ({ label: field.label!, value: textOf(doc[field.fieldname], field.fieldtype) }))
    .filter((row) => row.value)
    .slice(0, MOST_ROWS)
}

function textOf(value: unknown, fieldtype: string): string {
  if (fieldtype === 'Check') return value ? 'Yes' : ''
  if (Array.isArray(value)) return value.length ? `${value.length} ${value.length === 1 ? 'row' : 'rows'}` : ''
  return plain(value)
}

// Text fields hold HTML. Read through a parser, so nothing in it runs.
export function plain(value: unknown): string {
  if (value == null || typeof value === 'object') return ''
  const text = String(value)
  if (!/<[a-z!/]/i.test(text)) return text
  const spaced = text.replace(/<(br|\/p|\/div|\/li|\/h\d)[^>]*>/gi, '\n$&')
  return (new DOMParser().parseFromString(spaced, 'text/html').body.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim()
}
