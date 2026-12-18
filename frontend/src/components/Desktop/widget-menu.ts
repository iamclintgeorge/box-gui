// "Add Widget" in the desktop's menu. Number Cards come from the workspaces, so the list is the site's own.
import { addWidget } from '@/desktop/widgets'
import { orderedWorkspaces, useRegistry, workspaceCards } from '@/registry'
import type { DeskCard, OsStore } from '@/types'
import type { ContextMenuOption } from '@/components/OSContextMenu.vue'

export function widgetMenu(_os: OsStore): ContextMenuOption {
  const cards = numberCards()
  return {
    label: 'Add Widget',
    submenu: [
      { label: 'Box Health', icon: 'lucide-activity', onClick: () => addWidget('health') },
      { label: 'My To-dos', icon: 'lucide-list-checks', onClick: () => addWidget('todos') },
      { label: 'Calendar', icon: 'lucide-calendar', onClick: () => addWidget('calendar') },
      { label: 'Note', icon: 'lucide-sticky-note', onClick: () => addWidget('note') },
      ...(cards.length ? [{ separator: true }] : []),
      ...cards.map((card) => ({ label: card.label, icon: 'lucide-hash', onClick: () => addWidget('card', { ...card }) })),
    ],
  }
}

const MOST_CARDS = 12
function numberCards(): DeskCard[] {
  const all = useRegistry().apps().flatMap((app) => orderedWorkspaces(app.id).flatMap((space) => workspaceCards(app.id, space.id)))
  return [...new Map(all.map((card) => [card.name, card])).values()].slice(0, MOST_CARDS)
}
