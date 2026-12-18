// What a saved view holds, and telling which one a list is showing.
export interface ListLayout { filters?: unknown[]; sort?: unknown[]; columns?: unknown[]; quickFilterFields?: unknown[]; groupBy?: unknown }
export interface SavedView { name: string; layout: ListLayout }

// Compared as the server would give them back: an undefined member is the same as a missing one.
const same = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null)

// The strip of quick filters is left out: choosing which fields it offers doesn't change the list.
export function matchingView(views: SavedView[], layout: ListLayout): SavedView | undefined {
  return views.find(({ layout: saved }) => same(saved.filters, layout.filters) && same(saved.sort, layout.sort) && same(saved.columns, layout.columns))
}
