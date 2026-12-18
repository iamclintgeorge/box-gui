// The generated framed applet for a Desk app whose route is its own frontend (ADR-0043): one
// same-origin iframe over the route, so Gameplan's /g or Raven's /raven opens with no app-shipped
// applet file. Same origin, so the frame rides the session cookie. One component per route, kept so
// a window re-resolving the same applet keeps its frame instead of reloading it.
import { defineComponent, h } from 'vue'
import type { Component } from 'vue'

const byRoute = new Map<string, Component>()

export function framedRoute(route: string): Component {
  let component = byRoute.get(route)
  if (!component) {
    component = defineComponent({
      name: 'FramedRoute',
      setup: () => () => h('iframe', { src: route, title: route, class: 'block h-full w-full border-0' }),
    })
    byRoute.set(route, component)
  }
  return component
}
