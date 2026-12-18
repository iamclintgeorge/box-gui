// A doctype's form layout (tabs → sections → columns), built from its live meta with @framework/ui's
// building blocks. The OS keeps this small seam itself so it works with the ui package of every
// supported Frappe version (v16 ships buildLayoutFromMeta and useDoctypeMeta, not a combined hook).
import { computed } from 'vue'
import type { ComputedRef } from 'vue'
import { useDoctypeMeta } from '@framework/ui'
import { buildLayoutFromMeta } from '@framework/ui/FormLayout'

export interface DoctypeLayout {
  layout: ComputedRef<any[]>
  loading: ComputedRef<boolean>
  error: ComputedRef<unknown>
}

// One layout per doctype, shared by every form window showing it.
const cache = new Map<string, DoctypeLayout>()

export function useDoctypeLayout(doctype: string): DoctypeLayout {
  const cached = cache.get(doctype)
  if (cached) return cached
  const { meta, metas, loading, error } = useDoctypeMeta(doctype)
  const layout = computed(() => {
    if (!meta.value) return []
    const childMetas: Record<string, unknown[]> = {}
    for (const [name, childMeta] of Object.entries(metas.value as Record<string, { fields?: unknown[] }>)) {
      if (childMeta.fields) childMetas[name] = childMeta.fields
    }
    return buildLayoutFromMeta((meta.value as { fields?: unknown[] }).fields ?? [], { childMetas })
  })
  const result = { layout, loading, error }
  cache.set(doctype, result)
  return result
}
