// The lines Quick Look shows of a record: what is filled in, as plain text, in the form's order.
import { plainText } from '@/data/plain-text'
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
  return plainText(value, true)
}
