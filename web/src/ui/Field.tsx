import { Field } from '@base-ui/react/field'
import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from 'react'
import { cn } from './cn'

export function FormField({
  label,
  description,
  className,
  children,
}: {
  label: string
  description?: string
  className?: string
  children: ReactNode
}) {
  const autoId = useId()
  const control = isValidElement<{ id?: string }>(children) ? children : null
  const id = control?.props.id || autoId
  return (
    <Field.Root className={cn('grid gap-1', className)}>
      <label htmlFor={id} className="text-sm text-muted">
        {label}
      </label>
      {control ? cloneElement(control as ReactElement<{ id?: string }>, { id }) : children}
      {description ? <Field.Description className="text-xs text-muted">{description}</Field.Description> : null}
    </Field.Root>
  )
}
