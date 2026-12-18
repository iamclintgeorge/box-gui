// Telling which saved view a list shows, and what a bulk edit offers and sends.
import { describe, expect, it } from 'vitest'
import { matchingView } from '../saved-views'
import { editableFields, valueFor } from '../bulk-edit'

it('a view is the one shown while its filters, sort and columns match', () => {
  const layout = { filters: [['status', '=', 'Open']], sort: [], columns: [{ key: 'a' }], groupBy: null }
  const views = [{ name: 'Other', layout: { filters: [] } }, { name: 'Open', layout: JSON.parse(JSON.stringify(layout)) }]
  expect(matchingView(views, layout).name).toBe('Open')
  expect(matchingView(views, { ...layout, quickFilterFields: ['x'] }).name).toBe('Open')
  expect(matchingView(views, { ...layout, sort: ['b'] })).toBeUndefined()
})

describe('bulk edit', () => {
  const field = (fieldtype, over = {}) => ({ fieldname: fieldtype.toLowerCase(), label: fieldtype, fieldtype, options: '', ...over })
  it('offers simple fields that can be written', () => {
    const fields = [field('Select', { options: '\nOpen\nClosed' }), field('Table'), field('Password'), field('Data', { read_only: true }), field('Check')]
    expect(editableFields(fields).map((f) => f.fieldtype)).toEqual(['Select', 'Check'])
    expect(editableFields(fields)[0].choices).toEqual(['Open', 'Closed'])
  })
  it('sends numbers as numbers and an empty field as cleared', () => {
    expect([valueFor(field('Int'), '5'), valueFor(field('Int'), ''), valueFor(field('Data'), ''), valueFor(field('Check'), true)]).toEqual([5, 0, null, 1])
  })
})
