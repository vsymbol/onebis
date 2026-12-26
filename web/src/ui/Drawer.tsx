import { Drawer } from '@base-ui/react/drawer'
import type { ReactElement, ReactNode } from 'react'
import { ModalMarker } from './ModalMarker'

export function SideDrawer({
  open,
  onOpenChange,
  title,
  children,
  trigger,
}: {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  title: string
  children: ReactNode
  trigger?: ReactElement
}) {
  return (
    <Drawer.Root open={open} onOpenChange={onOpenChange} swipeDirection="right">
      {trigger ? <Drawer.Trigger render={trigger} /> : null}
      <Drawer.Portal>
        <Drawer.Backdrop className="desk-scrim fixed inset-0 bg-scrim/40 backdrop-blur-sm" />
        <Drawer.Popup aria-modal="true" className="desk-drawer fixed top-0 right-0 bottom-0 z-[var(--z-modal)] flex w-full max-w-sm flex-col border-l border-line bg-surface shadow-dialog">
          <ModalMarker />
          <Drawer.Title className="m-0 border-b border-line px-4 py-3 text-md font-medium">{title}</Drawer.Title>
          <Drawer.Content className="min-h-0 flex-1 overflow-auto p-4">{children}</Drawer.Content>
        </Drawer.Popup>
      </Drawer.Portal>
    </Drawer.Root>
  )
}
