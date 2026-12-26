import { Popover } from '@base-ui/react/popover'
import type { ReactElement, ReactNode } from 'react'

export function PopoverPanel({
  trigger,
  title,
  children,
}: {
  trigger: ReactElement
  title: string
  children: ReactNode
}) {
  return (
    <Popover.Root>
      <Popover.Trigger render={trigger} />
      <Popover.Portal>
        <Popover.Positioner sideOffset={8} align="start" className="overlay-positioner">
          <Popover.Popup className="glass-panel pop-panel w-72 rounded-xl p-3 shadow-pop">
            <Popover.Title className="m-0 text-sm font-medium text-ink">{title}</Popover.Title>
            <Popover.Description className="mt-2 text-sm text-muted">{children}</Popover.Description>
          </Popover.Popup>
        </Popover.Positioner>
      </Popover.Portal>
    </Popover.Root>
  )
}
