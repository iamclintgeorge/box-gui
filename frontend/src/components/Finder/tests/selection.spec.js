// The Finder tile selection, keyed by FinderItem key. Pure state — a plain click replaces, an
// additive one toggles, a marquee sets many, clear empties.
import { beforeEach, describe, expect, it } from 'vitest'
import { selectFinderTile, clearFinderSelection, isFinderTileSelected, selectedFinderTiles, setFinderSelection } from '../selection'

describe('Finder tile selection', () => {
  beforeEach(() => clearFinderSelection())

  it('selects a tile and reads it back', () => {
    selectFinderTile('finder:a')
    expect(isFinderTileSelected('finder:a')).toBe(true)
    expect(selectedFinderTiles()).toEqual(['finder:a'])
  })

  it('an additive click adds a tile, and takes it out again', () => {
    selectFinderTile('finder:a')
    selectFinderTile('finder:b', { additive: true })
    expect(selectedFinderTiles()).toEqual(['finder:a', 'finder:b'])
    selectFinderTile('finder:a', { additive: true })
    expect(selectedFinderTiles()).toEqual(['finder:b'])
  })

  it('a marquee replaces the whole set', () => {
    selectFinderTile('finder:a')
    setFinderSelection(['finder:b', 'finder:c'])
    expect(selectedFinderTiles()).toEqual(['finder:b', 'finder:c'])
  })

  it('a plain click: a new selection REPLACES the previous one', () => {
    selectFinderTile('finder:a')
    selectFinderTile('finder:b')
    expect(isFinderTileSelected('finder:a')).toBe(false)
    expect(isFinderTileSelected('finder:b')).toBe(true)
  })

  it('clears the selection (empty-grid click / Location change)', () => {
    selectFinderTile('finder:a')
    clearFinderSelection()
    expect(selectedFinderTiles()).toEqual([])
    expect(isFinderTileSelected('finder:a')).toBe(false)
  })
})
