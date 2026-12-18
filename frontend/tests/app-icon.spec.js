import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('@/data/api', () => ({ callPost: vi.fn(), setCsrf: vi.fn(), call: vi.fn() }))

import { callPost } from '@/data/api'
import { resetAppIcon, setAppIcon } from '@/box/app-icon'
import { COLOURS, GLYPHS, glyphIcon } from '@/box/app-icon-image'
import { initRegistry, useRegistry } from '@/registry'

const app = (payload) => ({ type: 'app', name: payload.id, target: '', sourceApp: payload.id, order: 0, payload })
const shown = () => useRegistry().app('firefox')

describe('app icons', () => {
  beforeEach(() => {
    const contributions = [app({ id: 'firefox', name: 'Firefox', logo: '/fox.svg' })]
    initRegistry({ registry: { schemaVersion: 1, contributions }, workspaces: {} })
  })

  it('shows a new icon at once, and the app\'s own again after a reset', async () => {
    for (const logo of ['/one.png', '/two.png']) {
      callPost.mockResolvedValueOnce({ logo })
      await setAppIcon('firefox', 'png')
      expect(shown().logo).toBe(logo)
      expect(useRegistry().apps()[0].logo).toBe(logo)
    }
    callPost.mockResolvedValueOnce({ logo: null })
    await resetAppIcon('firefox')
    expect(shown()).toMatchObject({ logo: '/fox.svg', customLogo: false })
  })

  it('keeps the old icon when Box GUI refuses the new one', async () => {
    callPost.mockRejectedValueOnce(new Error('no'))
    await expect(setAppIcon('firefox', 'png')).rejects.toThrow('no')
    expect(shown().logo).toBe('/fox.svg')
  })

  it('draws every glyph in white on the colour', () => {
    expect(GLYPHS).toHaveLength(24)
    for (const { svg } of GLYPHS) {
      const drawn = decodeURIComponent(glyphIcon(svg, COLOURS[0]))
      expect(drawn).toContain(COLOURS[0].from)
      expect(drawn).toContain('width="136"')
      expect(drawn).not.toContain('currentColor')
    }
  })
})
