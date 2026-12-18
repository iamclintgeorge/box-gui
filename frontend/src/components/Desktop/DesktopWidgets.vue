<script setup lang="ts">
import { defineAsyncComponent, ref } from 'vue'
import type { Component } from 'vue'
import { useOS } from '@/desktop'
import { removeWidget, shownAt, widgetHeight, WIDGET_W } from '@/desktop/widgets'
import OSContextMenu from '@/components/OSContextMenu.vue'
import MonthCalendar from '@/box/MonthCalendar.vue'
import CardWidget from './CardWidget.vue'
import NoteWidget from './NoteWidget.vue'
import type { Widget, WidgetKind } from '@/desktop/types'

const os = useOS()
const BODIES: Record<WidgetKind, Component> = {
  health: defineAsyncComponent(() => import('./HealthWidget.vue')),
  todos: defineAsyncComponent(() => import('./TodosWidget.vue')),
  calendar: MonthCalendar,
  card: CardWidget,
  note: NoteWidget,
}
const NAMES: Record<WidgetKind, string> = { health: 'Box health', todos: 'My to-dos', calendar: 'Calendar', card: 'Number card', note: 'Note' }

// Dragged from anywhere on it that isn't a control. The moves are heard on the window, because a quick
// drag leaves the widget before its first move; capturing the pointer instead would take the click from
// the buttons inside. A drag must not end in a click on what the widget holds.
const moving = ref<{ id: string; moved: boolean } | null>(null)
function onDown(widget: Widget, e: PointerEvent) {
  if (e.button !== 0 || (e.target as HTMLElement).closest('textarea,input')) return
  const at = shownAt(widget)
  const from = { x: e.clientX, y: e.clientY }
  const drag = { id: widget.id, moved: false }
  moving.value = drag
  const listening = new AbortController()
  const { signal } = listening
  const stop = () => {
    listening.abort()
    document.body.style.userSelect = ''
    if (drag.moved) Object.assign(widget, shownAt(widget))
    setTimeout(() => { moving.value = null })
  }
  document.body.style.userSelect = 'none'
  window.addEventListener('pointermove', (move) => {
    if (!move.buttons) return stop()
    const dx = move.clientX - from.x, dy = move.clientY - from.y
    if (!drag.moved && Math.hypot(dx, dy) < 5) return
    drag.moved = true
    moving.value = { ...drag }
    Object.assign(widget, { x: at.x + dx, y: at.y + dy })
  }, { signal })
  window.addEventListener('pointerup', stop, { signal })
  window.addEventListener('pointercancel', stop, { signal })
}
const onClickCapture = (e: MouseEvent) => { if (moving.value?.moved) { e.stopPropagation(); e.preventDefault() } }
</script>

<template>
  <OSContextMenu v-for="widget in os.state.widgets" :key="widget.id"
    :options="[{ label: 'Remove Widget', icon: 'lucide-trash-2', onClick: () => removeWidget(widget.id) }]">
    <section
      :aria-label="NAMES[widget.kind]"
      data-widget
      class="absolute z-[1] overflow-hidden rounded-6 border border-outline-gray-1 bg-surface-base p-3.5 text-ink-gray-8 shadow-lg"
      :style="{ left: shownAt(widget).x + 'px', top: shownAt(widget).y + 'px', width: WIDGET_W + 'px', height: widgetHeight(widget.kind) + 'px' }"
      @pointerdown="onDown(widget, $event)"
      @click.capture="onClickCapture"
    >
      <component :is="BODIES[widget.kind]" :widget="widget" />
    </section>
  </OSContextMenu>
</template>
