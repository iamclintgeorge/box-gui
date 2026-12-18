import { describe, expect, it } from 'vitest'
import { createApp } from 'vue'
import { framedRoute } from '../index'
import { loadApplet } from '@/registry/applets'

describe('framedRoute', () => {
  it('renders one iframe over the route', () => {
    const host = document.createElement('div')
    createApp(framedRoute('/g')).mount(host)
    expect(host.querySelectorAll('iframe')).toHaveLength(1)
    expect(host.querySelector('iframe').getAttribute('src')).toBe('/g')
  })

  it('reuses the component for the same route', () => {
    expect(framedRoute('/raven')).toBe(framedRoute('/raven'))
    expect(framedRoute('/raven')).not.toBe(framedRoute('/g'))
  })

  it('is what loadApplet returns for a route entry, without importing anything', async () => {
    const importer = () => { throw new Error('must not import') }
    const component = await loadApplet({ appId: 'gameplan', label: 'Gameplan', route: '/g', kind: 'framed', nav: false }, importer)
    expect(component).toBe(framedRoute('/g'))
  })
})
