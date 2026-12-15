export type DeskCommand = 'copy' | 'review' | 'preview' | 'versions' | 'focus' | 'find' | 'search'

const ACTIONS: readonly DeskCommand[] = ['copy', 'review', 'preview', 'versions', 'focus', 'find', 'search']

export function emitDeskCommand(action: DeskCommand) {
  window.dispatchEvent(new CustomEvent('studio-desk', { detail: action }))
}

export function isDeskCommand(value: unknown): value is DeskCommand {
  return typeof value === 'string' && (ACTIONS as readonly string[]).includes(value)
}
