// The generated framed applet for a Desk app whose route is its own frontend (ADR-0043): one
// same-origin iframe over the route, so Gameplan's /g or Raven's /raven opens with no app-shipped
// applet file. Same origin, so the frame rides the session cookie. One component per route, kept so
// a window re-resolving the same applet keeps its frame instead of reloading it.
// A page that loads after the unlock ended is only an error, so each load checks for that.
import { defineComponent, h } from 'vue'
import type { Component } from 'vue'
import { checkUnlocked } from '@/box/session'
import { shareInput } from './share-input'

const byRoute = new Map<string, Component>()

function onLoad(event: Event): void {
  shareInput(event.target as HTMLIFrameElement)
  void checkUnlocked()
}

export function framedRoute(route: string): Component {
  let component = byRoute.get(route)
  if (!component) {
    component = defineComponent({
      name: 'FramedRoute',
      setup: () => () => h('iframe', { src: route, title: route, class: 'block h-full w-full border-0', onLoad }),
    })
    byRoute.set(route, component)
  }
  return component
}
