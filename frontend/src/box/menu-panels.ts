// The panels that drop from the right end of the menu bar. One is open at a time.
import { ref } from 'vue'

export type MenuPanelName = 'control' | 'notifications'
export const openPanel = ref<MenuPanelName | null>(null)

export function togglePanel(name: MenuPanelName): void {
  openPanel.value = openPanel.value === name ? null : name
}
export const closePanel = (): void => { openPanel.value = null }
