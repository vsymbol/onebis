import { Field } from '@base-ui/react/field'
import type { ReactNode } from 'react'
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
  return (
    <Field.Root className={cn('grid gap-1', className)}>
      <Field.Label className="text-sm text-muted">{label}</Field.Label>
      {children}
      {description ? <Field.Description className="text-xs text-muted">{description}</Field.Description> : null}
    </Field.Root>
  )
}
