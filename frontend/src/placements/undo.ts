// Undo for moving, renaming, pinning and removing icons. Each write leaves behind how to take it back;
// the writes of one gesture (a group drag, say) happen in the same turn and are undone together.
import { reactive } from 'vue'

type Step = () => void
const KEPT = 50
const stacks = reactive<{ undo: Step[][]; redo: Step[][] }>({ undo: [], redo: [] })
let target: 'undo' | 'redo' = 'undo'
let replaying = false
let open: Step[] | null = null

export function rememberInverse(step: Step): void {
  if (!replaying) stacks.redo = []
  if (!open) {
    open = []
    stacks[target].push(open)
    if (stacks[target].length > KEPT) stacks[target].shift()
    queueMicrotask(() => { open = null })
  }
  open.unshift(step)
}

export const canUndo = (): boolean => stacks.undo.length > 0

export const undoPlacement = (): void => replay('undo', 'redo')
export const redoPlacement = (): void => replay('redo', 'undo')

function replay(from: 'undo' | 'redo', into: 'undo' | 'redo'): void {
  const steps = stacks[from].pop()
  if (!steps) return
  open = null
  target = into
  replaying = true
  try {
    steps.forEach((step) => step())
  } finally {
    target = 'undo'
    replaying = false
    open = null
  }
}
