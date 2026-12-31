import { Dialog } from '@base-ui/react/dialog'
import { useId, type ComponentProps, type ReactNode } from 'react'
import { cn } from './cn'
import { ModalMarker } from './ModalMarker'

export function DialogRoot(props: ComponentProps<typeof Dialog.Root>) {
  return <Dialog.Root {...props} />
}

export const dialogPlace = 'fixed top-[12vh] left-1/2 z-[var(--z-modal)] -translate-x-1/2'

export const dialogWidth = {
  sm: 'w-[calc(100vw-var(--spacing)*8)] max-w-md',
  md: 'w-[calc(100vw-var(--spacing)*8)] max-w-xl',
  lg: 'w-[calc(100vw-var(--spacing)*8)] max-w-dialog',
} as const

export function DialogPopup({
  title,
  description,
  footer,
  children,
  className,
  bodyClassName,
  size = 'md',
  alert = false,
}: {
  title: string
  description?: ReactNode
  footer?: ReactNode
  children: ReactNode
  className?: string
  bodyClassName?: string
  size?: 'sm' | 'md' | 'lg'
  /** 破坏性确认用警告对话框：说明后果，取消先获得焦点。 */
  alert?: boolean
}) {
  const descriptionId = useId()
  return (
    <Dialog.Portal>
      <Dialog.Backdrop className="desk-scrim fixed inset-0 bg-scrim/40 backdrop-blur-sm" />
      <Dialog.Popup
        aria-modal="true"
        {...(alert ? { role: 'alertdialog' as const, 'aria-describedby': descriptionId } : {})}
        className={cn(
          dialogPlace,
          'desk-pop flex max-h-[calc(100vh-24vh)] flex-col rounded-xl bg-surface p-5 shadow-dialog',
          dialogWidth[size],
          className,
        )}
      >
        <ModalMarker />
        <Dialog.Title className="m-0 flex-none text-md font-medium text-ink">{title}</Dialog.Title>
        {description ? (
          <Dialog.Description className="m-0 mt-1 flex-none text-xs text-muted">{description}</Dialog.Description>
        ) : null}
        <div id={alert ? descriptionId : undefined} className={cn('dialog-body mt-3 min-h-0 flex-1', bodyClassName)}>{children}</div>
        {footer ? <div className="dialog-foot mt-4 flex flex-none justify-end gap-2">{footer}</div> : null}
      </Dialog.Popup>
    </Dialog.Portal>
  )
}
