import { Tooltip } from '@base-ui/react/tooltip'
import type { ReactElement, ReactNode } from 'react'

export function Tip({ trigger, children, disabled = false }: { trigger: ReactElement; children: ReactNode; disabled?: boolean }) {
  return (
    <Tooltip.Root disabled={disabled}>
      <Tooltip.Trigger render={trigger} />
      <Tooltip.Portal>
        <Tooltip.Positioner sideOffset={6}>
          <Tooltip.Popup role="tooltip" className="z-50 max-w-64 rounded-md bg-ink px-2 py-1 text-xs text-surface shadow-pop">
            {children}
          </Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}

export function TooltipProvider({ children }: { children: ReactNode }) {
  return <Tooltip.Provider delay={300}>{children}</Tooltip.Provider>
}
