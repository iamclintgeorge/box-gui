// useRegistry() — the client-side Registry seam (store/registry.ts), the single
// projection layer over curated config. These tests pin the projections every generic
// renderer + os-api read: the ordered app collection, doctype→app ownership, the merged
// display-config singleton, the views collection, and the per-app dashboard-card
// collection. Backed by the real curated config (frappe/crm/erpnext) — no mocks.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  useRegistry, appForDoctype, getMeta, initRegistry, registerDoctype, knownApplet, listApplets, loadApplet,
  appWorkspaces, soleWorkspace, workspaceForSlug, orderedWorkspaces, defaultWorkspace,
  workspaceGroups, workspaceDoctypes, appDoctypes, defaultWorkspaceDoctypes,
} from '../src/registry'
import { bootWith as osBoot } from './fixtures/os-boot'

// Slice 2 (action model): the server folds command/action contributions into the registry
// alongside applets, so an app's manifest-declared Command/Action override (erpnext's New window)
// competes against the first-party OS defaults. These pin the client fold of those two new
// contribution types; the resolver tiebreak itself lives in tests/actions.spec.js.
describe('server-projected command/action contributions', () => {
  afterEach(() => initRegistry(null))

  const boot = (contributions) =>
    ({ user: 'a', csrf_token: 't', roles: [], registry: { schemaVersion: 1, contributions }, permissions: {} })
  const command = (id, title, sourceApp) =>
    ({ type: 'command', target: '', name: id, sourceApp, payload: { id, sourceApp, title, handler: { kind: 'run', ref: 'new-window' } } })
  const action = (cmd, sourceApp, when) =>
    ({ type: 'action', target: 'menubar:file', name: cmd, sourceApp, payload: { command: cmd, region: 'menubar:file', sourceApp, when } })

  it('folds a server command contribution into the commands collection', () => {
    initRegistry(boot([command('erpnext.window.new', 'New ERPNext window', 'erpnext')]))
    expect(useRegistry().commands()).toContainEqual(
      expect.objectContaining({ id: 'erpnext.window.new', sourceApp: 'erpnext', title: 'New ERPNext window' }),
    )
  })

  it('folds a server action contribution into the actions collection', () => {
    initRegistry(boot([action('frappe.window.new', 'erpnext', { activeApp: 'erpnext' })]))
    expect(useRegistry().actions()).toContainEqual(
      expect.objectContaining({ command: 'frappe.window.new', region: 'menubar:file', sourceApp: 'erpnext', when: { activeApp: 'erpnext' } }),
    )
  })

  it('carries a removal action (removed:true) through the fold unchanged (ADR-0014)', () => {
    const removal = {
      type: 'action', target: 'menubar:file', name: 'frappe.window.close', sourceApp: 'erpnext',
      payload: { command: 'frappe.window.close', region: 'menubar:file', sourceApp: 'erpnext', when: { activeApp: 'erpnext' }, removed: true },
    }
    initRegistry(boot([removal]))
    expect(useRegistry().actions()).toContainEqual(
      expect.objectContaining({ command: 'frappe.window.close', sourceApp: 'erpnext', removed: true }),
    )
  })

  it('has empty command/action collections offline (first-party defaults stay in @/actions)', () => {
    initRegistry(null)
    expect(useRegistry().commands()).toEqual([])
    expect(useRegistry().actions()).toEqual([])
  })

  // ADR-0014 item 4: appKind classifies each contributing app from the folded registry alone —
  // a feature app ships a doctype/view/applet/card; a pure-customization app only chrome.
  it('classifies an app shipping an applet as a feature app, and a chrome-only app as pure-customization', () => {
    const applet = { type: 'applet', target: '', name: 'erpnext.r', sourceApp: 'erpnext', payload: { appletId: 'erpnext.r', appId: 'erpnext', assetUrl: '/r.js', label: 'R' } }
    initRegistry(boot([applet, action('frappe.window.close', 'tweaks', { activeApp: 'crm' })]))
    expect(useRegistry().appKind('erpnext')).toBe('feature')
    expect(useRegistry().appKind('tweaks')).toBe('pure-customization')
  })
})

// Slice 04 (ADR-0021): os.py projects an app's os_app.default_surface as a SEPARATE
// `default-surface` contribution (target = appId), kept apart from the `app` identity
// contribution so the two layer independently. The client reads the merged reference via
// useRegistry().defaultSurface(app); the resolver that turns it into a Surface is slice 05.
describe('default-surface contributions', () => {
  afterEach(() => initRegistry(null))

  const boot = (contributions) =>
    ({ user: 'a', csrf_token: 't', roles: [], registry: { schemaVersion: 1, contributions }, permissions: {} })
  const app = (id, name) => ({ type: 'app', target: '', name: id, sourceApp: id, payload: { id, name }, order: 0 })
  const surface = (appId, ref, name = 'default', order = 0) =>
    ({ type: 'default-surface', target: appId, name, sourceApp: appId, payload: ref, order })

  it('reads an app applet reference (the own-app shape)', () => {
    initRegistry(boot([app('raven', 'Raven'), surface('raven', { applet: 'chat' })]))
    expect(useRegistry().defaultSurface('raven')).toEqual({ applet: 'chat' })
  })

  it('carries an app-qualified cross-app reference through as data', () => {
    initRegistry(boot([app('erpnext', 'ERPNext'), surface('erpnext', { dashboard: true, app: 'crm' })]))
    expect(useRegistry().defaultSurface('erpnext')).toEqual({ dashboard: true, app: 'crm' })
  })

  it('is null for an app that declares no default surface', () => {
    initRegistry(boot([app('crm', 'CRM')]))
    expect(useRegistry().defaultSurface('crm')).toBeNull()
  })

  it('is independent of the app identity contribution (separate layering)', () => {
    // An app may carry identity but no surface reference; identity is unaffected by the absence.
    initRegistry(boot([app('crm', 'CRM Live')]))
    expect(useRegistry().app('crm')?.name).toBe('CRM Live')
    expect(useRegistry().defaultSurface('crm')).toBeNull()
  })

  it('layers App<Site<User via the existing singleton patch-merge (higher order wins)', () => {
    // App-default applet, then a User-layer override of the SAME singleton (target=app): the
    // partial higher-layer patch replaces only the surface reference — the same shallow merge display uses.
    initRegistry(boot([
      app('raven', 'Raven'),
      surface('raven', { applet: 'chat' }, 'default', 0),       // App-default layer
      surface('raven', { applet: 'reports' }, 'user', 2),        // User layer (sorted later → wins)
    ]))
    expect(useRegistry().defaultSurface('raven')).toEqual({ applet: 'reports' })
  })
})

// Slice 06 (ADR-0039 rule 2): an app declares menu-bar menus in its `os/menus.json`; the server
// projects each as an `app-menu` contribution whose `target` is the owning app. useRegistry().menus
// folds them per owning app — deduped by id (first-seen wins) and sorted by declared order — and
// drops loudly a menu whose target is not a real OS app (the grammar stays closed).
describe('app-declared menu contributions', () => {
  afterEach(() => initRegistry(null))
  const boot = (contributions) =>
    ({ user: 'a', csrf_token: 't', roles: [], registry: { schemaVersion: 1, contributions }, permissions: {} })
  const app = (id) => ({ type: 'app', target: '', name: id, sourceApp: id, payload: { id, name: id }, order: 0 })
  const menu = (id, title, target, sourceApp, order) =>
    ({ type: 'app-menu', target, name: id, sourceApp, payload: { id, title, order } })

  it('folds a menu into its owning app\'s collection, sorted by declared order', () => {
    initRegistry(boot([app('erpnext'), menu('reports', 'Reports', 'erpnext', 'erpnext', 20), menu('create', 'Create', 'erpnext', 'erpnext', 10)]))
    expect(useRegistry().menus('erpnext')).toEqual([
      { id: 'create', title: 'Create', order: 10 },
      { id: 'reports', title: 'Reports', order: 20 },
    ])
  })

  it('accepts a menu authored by another app into a real app\'s band (cross-app extension)', () => {
    initRegistry(boot([app('erpnext'), app('acme'), menu('pricing', 'Pricing', 'erpnext', 'acme', 25)]))
    expect(useRegistry().menus('erpnext')).toEqual([{ id: 'pricing', title: 'Pricing', order: 25 }])
  })

  it('drops loudly a menu whose target is not a real OS app (frame or typo)', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    initRegistry(boot([app('erpnext'), menu('x', 'X', 'notanapp', 'erpnext', 0), menu('y', 'Y', 'menubar:file', 'erpnext', 0)]))
    expect(useRegistry().menus('notanapp')).toEqual([])
    expect(useRegistry().menus('menubar:file')).toEqual([])
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('not an OS app'))
    warn.mockRestore()
  })

  it('dedupes a doubly-declared menu id by first-seen (a later app can\'t silently retitle it)', () => {
    initRegistry(boot([app('erpnext'), menu('reports', 'Reports', 'erpnext', 'erpnext', 0), menu('reports', 'Hijacked', 'erpnext', 'acme', 0)]))
    expect(useRegistry().menus('erpnext')).toEqual([{ id: 'reports', title: 'Reports', order: 0 }])
  })

  it('is empty for an app that declares no menus', () => {
    initRegistry(boot([app('erpnext')]))
    expect(useRegistry().menus('erpnext')).toEqual([])
  })
})

describe('apps', () => {
  it('returns the installed apps in registry order', () => {
    expect(useRegistry().apps().map((a) => a.id)).toEqual(['frappe', 'crm', 'erpnext'])
  })

  it('app(id) looks up one app, undefined for unknown', () => {
    expect(useRegistry().app('crm')?.name).toBe('CRM')
    expect(useRegistry().app('nope')).toBeUndefined()
  })
})

describe('appForDoctype', () => {
  // Ownership rides boot workspace data now (ADR-0042) — seed the fixture (crm→[CRM Lead…],
  // erpnext→[Sales Invoice…], frappe→[User…]); the retired AppDef.modules used to supply it.
  beforeEach(() => initRegistry(osBoot()))
  afterEach(() => initRegistry(null))

  it('resolves a doctype to the app whose workspace lists it', () => {
    expect(appForDoctype('CRM Lead')).toBe('crm')
    expect(appForDoctype('Sales Invoice')).toBe('erpnext')
    expect(appForDoctype('User')).toBe('frappe')
  })

  it('falls back to frappe for an unowned doctype', () => {
    expect(appForDoctype('No Such Doctype')).toBe('frappe')
  })

  it('owns an uncurated workspace doctype (no display config) via boot workspace data', () => {
    // The bug this fixed: a doctype delivered only by a workspace (no DISPLAY contribution) must
    // still resolve to its app, else its list URL projects under frappe. Build the boot by hand so
    // 'CRM Call Log' has NO display contribution — ownership can only come from the workspace fold.
    initRegistry({
      user: 'a', csrf_token: 't', roles: [], permissions: {},
      registry: { schemaVersion: 1, contributions: [{ type: 'app', target: '', name: 'crm', sourceApp: 'crm', order: 0, payload: { id: 'crm', name: 'CRM' } }] },
      workspaces: { crm: [{ id: 'fcrm', label: 'CRM', isDefault: true, doctypes: ['CRM Call Log'] }] },
    })
    expect(appForDoctype('CRM Call Log')).toBe('crm')
  })
})

describe('displayConfig', () => {
  it('returns the merged display singleton, null for unknown', () => {
    expect(useRegistry().displayConfig('User')).toBe(getMeta('User'))
    expect(useRegistry().displayConfig('User')?.label).toBe('User')
    expect(useRegistry().displayConfig('No Such Doctype')).toBeNull()
  })
})

describe('views', () => {
  it('projects the builtin list+form collection for a known doctype', () => {
    expect(useRegistry().views('User')).toEqual([
      { view: 'list', label: 'List', builtin: true },
      { view: 'form', label: 'Form', builtin: true },
    ])
  })

  it('is empty for an unknown doctype', () => {
    expect(useRegistry().views('No Such Doctype')).toEqual([])
  })
})

// Step 5 (ADR-0011): the registry is seeded at boot from the server-PROJECTED Registry —
// the server payloads (label/title/columns/status from Desk meta) are indexed DIRECTLY,
// and the client overlays OS-native presentation (branding/icons/status palettes)
// keyed by id. config/* is decoration, not the source of "what exists". Each spec uses
// distinct doctypes/apps so the module-singleton index stays isolated; afterEach resets it.
describe('applet contributions', () => {
  it('lists the first-party applets with their owning app + label', () => {
    expect(listApplets()).toContainEqual({ appletId: 'my-todos', appId: 'frappe', label: 'My open ToDos' })
  })

  it('knownApplet is true only for a registered id under its owning app', () => {
    expect(knownApplet('frappe', 'my-todos')).toBe(true)
    expect(knownApplet('crm', 'my-todos')).toBe(false) // wrong app
    expect(knownApplet('frappe', 'ghost')).toBe(false) // unknown id
  })

  // The assetUrl branch is the architecture's real promise: a separately-built artifact
  // loaded at runtime by native dynamic import. The importer is injected so the branch is
  // unit-testable without a real network module (the jsdom env can't fetch /assets/*).
  it('loadApplet dynamic-imports the assetUrl for a separately-built applet', async () => {
    const fake = { default: { name: 'ErpHello' } }
    const urls = []
    const importer = (url) => { urls.push(url); return Promise.resolve(fake) }
    const comp = await loadApplet({ appId: 'erpnext', label: 'X', assetUrl: '/assets/erpnext/os-applets/hello.js' }, importer)
    expect(urls).toEqual(['/assets/erpnext/os-applets/hello.js'])
    expect(comp).toBe(fake.default) // the module default export IS the SFC
  })

  it('loadApplet uses the static load() for a first-party applet (no assetUrl)', async () => {
    const fake = { default: { name: 'Local' } }
    const importer = () => { throw new Error('should not import by url') }
    const comp = await loadApplet({ appId: 'frappe', label: 'X', load: () => Promise.resolve(fake) }, importer)
    expect(comp).toBe(fake.default)
  })
})

describe('server-projected registry', () => {
  afterEach(() => initRegistry(null))

  const boot = (contributions, schemaVersion = 1) =>
    ({ user: 'a', csrf_token: 't', roles: [], registry: { schemaVersion, contributions }, permissions: {} })
  const app = (id, name) => ({ type: 'app', target: '', name: id, sourceApp: id, payload: { id, name }, order: 0 })
  const display = (dt, payload, sourceApp = 'frappe') =>
    ({ type: 'display-config', target: dt, name: 'display', sourceApp, payload })
  const view = (dt, name, order) =>
    ({ type: 'doctype-view', target: dt, name, sourceApp: 'frappe', payload: { view: name, label: name, builtin: true }, order })
  const applet = (appletId, appId, assetUrl, label) =>
    ({ type: 'applet', target: '', name: appletId, sourceApp: appId, payload: { appletId, appId, assetUrl, label }, order: 0 })

  it('folds a server applet contribution into the index (ADR-0009 server emission)', () => {
    // erp-hello is no longer hardcoded — it arrives from erpnext's os/applets/ manifest at boot.
    initRegistry(boot([app('erpnext', 'ERPNext'),
      applet('erp-hello', 'erpnext', '/assets/erpnext/os-applets/hello.js', 'ERPNext Hello')]))
    expect(listApplets()).toContainEqual({ appletId: 'erp-hello', appId: 'erpnext', label: 'ERPNext Hello' })
    expect(knownApplet('erpnext', 'erp-hello')).toBe(true)
    expect(listApplets()).toContainEqual({ appletId: 'my-todos', appId: 'frappe', label: 'My open ToDos' }) // first-party kept
  })

  it('indexes the server payload directly for a doctype config does not curate', () => {
    // 'Widget' is absent from config/doctypes — it must still appear, from server meta.
    initRegistry(boot([app('frappe', 'Frappe'), display('Widget', { label: 'Widget' })]))
    const reg = useRegistry()
    expect(reg.displayConfig('Widget')?.label).toBe('Widget')
    expect(appForDoctype('Widget')).toBe('frappe') // ownership from the display-config sourceApp
  })

  it('overlays the OS-native look over the server payload (ADR-0028)', () => {
    // User is curated with an OS-native color; the overlay wins over the server's look, while
    // the server still owns the textual label. Presentation semantics are no longer on the meta.
    initRegistry(boot([app('frappe', 'Frappe'), display('User', { label: 'Server User', color: 'gray' })]))
    const meta = useRegistry().displayConfig('User')
    expect(meta?.label).toBe('Server User') // server owns the textual fields
    expect(meta?.color).toBe('blue') // OS-native curated color wins over the server payload
  })

  it('overlays only the look for a generic doctype; carries no presentation semantics', () => {
    // Warehouse is a generic placeholder meta — only its OS-native color/icon stays curated; the
    // title/status/columns come live from get_doctype_meta now (ADR-0028), never on the Registry.
    initRegistry(boot([app('erpnext', 'ERPNext'), display('Warehouse', { label: 'Warehouse' }, 'erpnext')]))
    const meta = useRegistry().displayConfig('Warehouse')
    expect(meta?.color).toBe('orange') // OS-native color overlaid
    expect(meta?.statusField).toBeUndefined() // presentation semantics are live, not on the meta
    expect(meta?.listColumns).toBeUndefined()
  })

  it('patch-merges a later display-config over an app default (ADR-0007)', () => {
    // App default, then a Property-Setter-style site patch for the same doctype: shallow merge.
    initRegistry(boot([
      app('crm', 'CRM'),
      display('Lead Thing', { label: 'Lead Thing', color: 'gray' }, 'crm'),
      { ...display('Lead Thing', { color: 'blue' }, '__site__'), name: 'patch', order: 1 },
    ]))
    const meta = useRegistry().displayConfig('Lead Thing')
    expect(meta?.label).toBe('Lead Thing') // kept from the app default
    expect(meta?.color).toBe('blue') // overridden by the site patch
  })

  it('enriches the app payload with curated branding + server identity', () => {
    initRegistry(boot([app('crm', 'CRM Live'), display('Contact', { label: 'Contact', titleField: 'name' }, 'crm')]))
    const crm = useRegistry().app('crm')
    expect(crm?.name).toBe('CRM Live') // server identity wins
    expect(crm?.hex).toBe('#0a9a8d') // curated branding overlaid
  })

  it('serves builtin views from the server doctype-view contributions', () => {
    initRegistry(boot([app('frappe', 'Frappe'),
      display('Gadget', { label: 'Gadget', titleField: 'name' }), view('Gadget', 'list', 0), view('Gadget', 'form', 1)]))
    expect(useRegistry().views('Gadget').map((v) => v.view)).toEqual(['list', 'form'])
  })

  it('tolerates an unknown (newer) schemaVersion — indexes the types it knows', () => {
    initRegistry(boot([app('frappe', 'Frappe'), display('User', { label: 'User', titleField: 'name' })], 99))
    expect(useRegistry().apps().map((a) => a.id)).toEqual(['frappe'])
    expect(useRegistry().displayConfig('User')?.label).toBe('User')
  })

  it('falls back to the full config seed for a legacy bare-array registry', () => {
    initRegistry({ user: 'a', csrf_token: 't', roles: [], registry: [], permissions: {} })
    expect(useRegistry().apps().length).toBe(3)
    expect(getMeta('CRM Lead')).not.toBeNull() // the config display seed still loads offline
  })

  it('treats a non-Registry object as offline — full seed', () => {
    initRegistry({ user: 'a', csrf_token: 't', roles: [], registry: { nonsense: true }, permissions: {} })
    expect(useRegistry().apps().length).toBe(3)
    expect(getMeta('User')).not.toBeNull()
  })
})

// registerDoctype folds a server-resolved (uncurated) doctype into the LIVE index on demand —
// the deep-link path so /os/<app>/<Any DocType> opens its list. It mirrors the boot fold, so a
// runtime doctype lights up getMeta/views and derives its owning app exactly like a booted one.
describe('registerDoctype (on-demand resolution)', () => {
  afterEach(() => initRegistry(null))

  const display = (dt, payload, sourceApp) =>
    ({ type: 'display-config', target: dt, name: 'display', sourceApp, payload })
  const view = (dt, name, sourceApp, order) =>
    ({ type: 'doctype-view', target: dt, name, sourceApp, payload: { view: name, label: name, builtin: true }, order })

  it('folds an uncurated doctype so getMeta, views and its owning app light up', () => {
    initRegistry(null) // offline seed carries the frappe/crm/erpnext apps
    expect(getMeta('CRM Territory')).toBeNull() // absent from the curated registry
    registerDoctype([
      display('CRM Territory', { label: 'CRM Territory', titleField: 'territory_name' }, 'crm'),
      view('CRM Territory', 'list', 'crm', 0),
      view('CRM Territory', 'form', 'crm', 1),
    ])
    expect(getMeta('CRM Territory')?.label).toBe('CRM Territory')
    expect(appForDoctype('CRM Territory')).toBe('crm') // owning app from the contribution sourceApp
    expect(useRegistry().views('CRM Territory').map((v) => v.view)).toEqual(['list', 'form'])
  })

  it('falls back to frappe when the resolved owner is not a known OS app', () => {
    initRegistry(null)
    registerDoctype([display('HD Ticket', { label: 'HD Ticket', titleField: 'subject' }, 'helpdesk')])
    expect(getMeta('HD Ticket')?.label).toBe('HD Ticket') // the list still resolves
    expect(appForDoctype('HD Ticket')).toBe('frappe') // unknown owner → opens under frappe
  })
})

// Workspaces (ADR-0042): the seeded slugs delivered by boot are the app's workspace ids — the sole
// source now that AppDef.modules is retired (an app with no boot data has no workspaces).
// soleWorkspace drives the single-workspace hub-skip.
describe('workspaces (ADR-0042)', () => {
  afterEach(() => initRegistry(null))

  const bootWith = (workspaces) =>
    ({ user: 'a', csrf_token: 't', roles: [], registry: { schemaVersion: 1, contributions: [] }, permissions: {}, workspaces })

  it('appWorkspaces returns the seeded boot slugs, in order', () => {
    initRegistry(bootWith({ erpnext: [{ id: 'selling', label: 'Selling' }, { id: 'stock', label: 'Stock' }] }))
    expect(appWorkspaces('erpnext')).toEqual(['selling', 'stock'])
  })

  it('appWorkspaces is empty for an app the server shipped no workspace data for', () => {
    initRegistry(bootWith({}))
    expect(appWorkspaces('crm')).toEqual([])
  })

  it('soleWorkspace resolves a single-workspace app to its one slug', () => {
    initRegistry(bootWith({ demoday: [{ id: 'demo_day', label: 'Demo Day' }] }))
    expect(soleWorkspace('demoday')).toBe('demo_day')
  })

  it('soleWorkspace is undefined for a multi-workspace app (the hub earns its place)', () => {
    initRegistry(bootWith({ erpnext: [{ id: 'selling', label: 'Selling' }, { id: 'stock', label: 'Stock' }] }))
    expect(soleWorkspace('erpnext')).toBeUndefined()
  })

  it('soleWorkspace is undefined for an app with no workspace data at all', () => {
    initRegistry(bootWith({}))
    expect(soleWorkspace('ghost')).toBeUndefined()
  })

  it('workspaceForSlug validates membership against the seeded set', () => {
    initRegistry(bootWith({ erpnext: [{ id: 'selling', label: 'Selling' }] }))
    expect(workspaceForSlug('erpnext', 'selling')).toBe('selling')
    expect(workspaceForSlug('erpnext', 'ghost')).toBeUndefined()
  })

  // The hub (slice 04) reads the full WorkspaceInfo rows — it needs the labels the id-only
  // appWorkspaces throws away — and opens onto the default workspace.
  it('orderedWorkspaces returns the seeded WorkspaceInfo rows, labels and order intact', () => {
    const rows = [{ id: 'selling', label: 'Selling', isDefault: false }, { id: 'stock', label: 'Stock', isDefault: true }]
    initRegistry(bootWith({ erpnext: rows }))
    expect(orderedWorkspaces('erpnext')).toEqual(rows)
  })

  it('orderedWorkspaces is empty for an app the server shipped no workspace data for', () => {
    initRegistry(bootWith({}))
    expect(orderedWorkspaces('ghost')).toEqual([])
  })

  it('defaultWorkspace picks the is_default row', () => {
    initRegistry(bootWith({ erpnext: [{ id: 'selling', label: 'Selling', isDefault: false }, { id: 'stock', label: 'Stock', isDefault: true }] }))
    expect(defaultWorkspace('erpnext')).toBe('stock')
  })

  it('defaultWorkspace falls back to the first (lowest sequence) row when none is flagged', () => {
    initRegistry(bootWith({ erpnext: [{ id: 'selling', label: 'Selling', isDefault: false }, { id: 'stock', label: 'Stock', isDefault: false }] }))
    expect(defaultWorkspace('erpnext')).toBe('selling')
  })

  it('defaultWorkspace is undefined for an app with no workspace data', () => {
    initRegistry(bootWith({}))
    expect(defaultWorkspace('ghost')).toBeUndefined()
  })

  // Boot delivers each workspace's doctypes (ADR-0042), the sync source every consumer reads.
  const sell = { id: 'selling', label: 'Selling', isDefault: false, doctypes: ['Quotation', 'Sales Order'] }
  const stock = { id: 'stock', label: 'Stock', isDefault: true, doctypes: ['Item', 'Sales Order'] }

  it('workspaceGroups returns the boot workspaces with their doctypes', () => {
    initRegistry(bootWith({ erpnext: [sell, stock] }))
    expect(workspaceGroups('erpnext')).toEqual([sell, stock])
  })

  it('workspaceGroups is empty for an app the server shipped no workspace data for', () => {
    initRegistry(bootWith({}))
    expect(workspaceGroups('crm')).toEqual([])
  })

  it('workspaceDoctypes returns a single workspace doctype set; empty for an unknown workspace', () => {
    initRegistry(bootWith({ erpnext: [sell, stock] }))
    expect(workspaceDoctypes('erpnext', 'selling')).toEqual(['Quotation', 'Sales Order'])
    expect(workspaceDoctypes('erpnext', 'ghost')).toEqual([])
  })

  it('appDoctypes is the deduped union across the app workspaces', () => {
    initRegistry(bootWith({ erpnext: [sell, stock] }))
    expect(appDoctypes('erpnext')).toEqual(['Quotation', 'Sales Order', 'Item'])
  })

  it('defaultWorkspaceDoctypes returns the default workspace doctypes (else the first)', () => {
    initRegistry(bootWith({ erpnext: [sell, stock] }))
    expect(defaultWorkspaceDoctypes('erpnext')).toEqual(['Item', 'Sales Order']) // stock is is_default
    initRegistry(bootWith({ crm: [{ id: 'fcrm', label: 'FCRM', isDefault: false, doctypes: ['Lead'] }] }))
    expect(defaultWorkspaceDoctypes('crm')).toEqual(['Lead']) // no default flagged → first
  })
})
