// Dropping tiles onto the dock, from the desktop or the Finder. They land at the gap Dock.vue opened
// under the pointer (dockDrop.index), or at the end when there is none.
import { dockDrop } from '@/desktop/geometry'
import { dockInsertDeltas } from '@/desktop/dock-model'
import { usePlacements, writePlacementOverride } from '@/placements'
import type { SurfaceRef } from '@/types'

export function dropOnDock(refs: SurfaceRef[]): void {
  const dock = usePlacements().dock()
  for (const { ref, order } of dockInsertDeltas(dock, refs, dockDrop.index ?? dock.length))
    void writePlacementOverride({ region: 'dock', ref, position: { order } })
}
