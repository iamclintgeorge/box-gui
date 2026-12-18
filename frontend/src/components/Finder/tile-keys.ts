// The keyboard in a grid of Finder tiles: arrows move the selection, Shift extends it, and the rest acts
// on what is selected. It reads the tiles' places off the screen, so headings and wrapping don't matter.
import { arrowDirection, nextInDirection } from '@/desktop/arrow-keys'
import { eventBinding } from '@/actions/shortcuts'
import { clearFinderSelection, selectFinderTile, selectedFinderTiles, setFinderSelection } from './selection'

export interface TileActions { open(): void; look(): void; remove?(): void }

const tilesIn = (body: HTMLElement) => [...body.querySelectorAll<HTMLElement>('[data-finder-tile]')]
const keyOf = (tile: HTMLElement) => tile.dataset.finderTile!

export function onTileKeys(e: KeyboardEvent, body: HTMLElement, actions: TileActions): void {
  if ((e.target as HTMLElement).closest('input,textarea')) return
  const keys: Record<string, () => void> = {
    enter: actions.open,
    ' ': actions.look,
    escape: clearFinderSelection,
    'mod+a': () => setFinderSelection(tilesIn(body).map(keyOf)),
    ...(actions.remove ? { delete: actions.remove, backspace: actions.remove } : {}),
  }
  const direction = arrowDirection(e.key)
  const act = direction && !e.ctrlKey && !e.metaKey && !e.altKey ? () => move(body, direction, e.shiftKey) : keys[eventBinding(e) ?? '']
  if (!act) return
  // A key on a button that isn't a tile belongs to that button.
  const button = (e.target as HTMLElement).closest('button')
  if (button && !button.dataset.finderTile && (e.key === 'Enter' || e.key === ' ')) return
  e.preventDefault()
  e.stopPropagation()
  act()
}

function move(body: HTMLElement, direction: NonNullable<ReturnType<typeof arrowDirection>>, extend: boolean): void {
  const tiles = tilesIn(body)
  const from = selectedFinderTiles().at(-1)
  const points = tiles.map((tile) => ({ key: keyOf(tile), x: tile.getBoundingClientRect().x, y: tile.getBoundingClientRect().y }))
  const key = from ? nextInDirection(points, from, direction) : points[0]?.key
  if (!key) return
  if (!extend) selectFinderTile(key)
  else if (!selectedFinderTiles().includes(key)) selectFinderTile(key, { additive: true })
  const tile = tiles.find((candidate) => keyOf(candidate) === key)
  tile?.focus({ preventScroll: true })
  tile?.scrollIntoView({ block: 'nearest' })
}
