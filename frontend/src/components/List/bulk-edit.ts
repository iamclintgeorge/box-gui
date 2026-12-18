// Which fields can be set on many records at once, and the value to send.
import type { DoctypeField } from '@/data/types'

const SIMPLE = new Set(['Data', 'Select', 'Check', 'Date', 'Datetime', 'Int', 'Float', 'Currency', 'Percent', 'Small Text', 'Text', 'Link'])
export interface EditableField { fieldname: string; label: string; fieldtype: string; choices: string[]; reqd: boolean }

export function editableFields(fields: DoctypeField[]): EditableField[] {
  return fields
    .filter((field) => SIMPLE.has(field.fieldtype) && !field.read_only && field.label)
    .map((field) => ({
      fieldname: field.fieldname, label: field.label!, fieldtype: field.fieldtype, reqd: !!field.reqd,
      choices: field.fieldtype === 'Select' ? String(field.options ?? '').split('\n').filter(Boolean) : [],
    }))
}

const NUMBERS = new Set(['Int', 'Float', 'Currency', 'Percent'])
export function valueFor(field: EditableField, value: unknown): unknown {
  if (field.fieldtype === 'Check') return value ? 1 : 0
  if (value === '' || value == null) return NUMBERS.has(field.fieldtype) ? 0 : null
  return NUMBERS.has(field.fieldtype) ? Number(value) : value
}
