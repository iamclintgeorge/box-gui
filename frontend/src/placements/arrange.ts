// Tidying the desktop: close the gaps between icons, or sort them by name.
import { desktopRef } from '@/desktop/geometry'
import { layoutDesktop, rowsPerColumn } from '@/desktop/grid'
import { placementView, usePlacements, writePlacementOverride } from '@/placements'
import type { ResolvedPlacement } from '@/types'

export function cleanUpDesktop(): void {
  const pins = usePlacements().desktop()
  const cells = layoutDesktop(pins, desktopRef.h)
  const at = new Map(pins.map((pin, i) => [pin, cells[i]]))
  placeInOrder([...pins].sort((a, b) => at.get(a)!.column - at.get(b)!.column || at.get(a)!.row - at.get(b)!.row))
}

export function sortDesktopByName(): void {
  const name = (pin: ResolvedPlacement) => placementView(pin).label
  placeInOrder([...usePlacements().desktop()].sort((a, b) => name(a).localeCompare(name(b))))
}

function placeInOrder(pins: ResolvedPlacement[]): void {
  const rows = rowsPerColumn(desktopRef.h)
  pins.forEach((pin, i) => {
    const position = { column: Math.floor(i / rows), row: i % rows }
    if (pin.position?.column === position.column && pin.position?.row === position.row) return
    void writePlacementOverride({ region: 'desktop', ref: pin.ref, position })
  })
}
