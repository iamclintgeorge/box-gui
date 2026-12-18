// Restart, Shut Down and Sleep in the System menu. They ask first, because the box serves the whole
// network: everyone's sites go down with it.
import { dialog, toast } from 'frappe-ui'
import { registerRunHandlers } from '@/actions'
import { power } from './system'
import type { PowerAction } from './system'

const ASK: Record<'restart' | 'shutdown', { title: string; message: string; confirmLabel: string }> = {
  restart: { title: 'Restart this box?', message: 'Its sites and apps will be unavailable until it is back.', confirmLabel: 'Restart' },
  shutdown: { title: 'Shut down this box?', message: 'Its sites and apps stop for everyone until someone turns it on again.', confirmLabel: 'Shut Down' },
}

const run = (action: PowerAction) => power(action).catch((error: Error) => { toast.error(error.message) })
const ask = (action: 'restart' | 'shutdown') => dialog.confirm({ ...ASK[action], theme: 'red', onConfirm: () => run(action) })

export function initPower(): void {
  registerRunHandlers({
    'power-restart': () => ask('restart'),
    'power-shutdown': () => ask('shutdown'),
    'power-sleep': () => void run('sleep'),
  })
}
