// Moving a selection with the arrow keys among items placed anywhere: the nearest one that way.
import type { Direction } from './tiling'

const ARROWS: Record<string, Direction> = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' }
export const arrowDirection = (key: string): Direction | undefined => ARROWS[key]

// `key` of the item to go to, or null at the edge. Going sideways counts double, so the item straight
// ahead wins over a closer one off to the side.
export function nextInDirection(items: { key: string; x: number; y: number }[], from: string, direction: Direction): string | null {
  const start = items.find((item) => item.key === from)
  if (!start) return items[0]?.key ?? null
  const across = direction === 'left' || direction === 'right'
  const sign = direction === 'left' || direction === 'up' ? -1 : 1
  let best: { key: string; cost: number } | null = null
  for (const item of items) {
    const ahead = sign * (across ? item.x - start.x : item.y - start.y)
    const aside = Math.abs(across ? item.y - start.y : item.x - start.x)
    // Less ahead than aside is another direction.
    if (ahead <= 1 || aside > ahead * 2) continue
    const cost = ahead + aside * 2
    if (!best || cost < best.cost) best = { key: item.key, cost }
  }
  return best?.key ?? null
}
