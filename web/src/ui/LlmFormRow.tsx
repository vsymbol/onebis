import { cloneElement, isValidElement, useId, type ReactElement, type ReactNode } from 'react'
import { cn } from './cn'

/**
 * One row in `.llm-form` (left label, right control). Pairs with vertical `FormField` on other pages.
 * Uses native labels so rows stay direct grid children; Base UI `Field.Label` must sit under `Field.Root` and breaks this layout.
 */
export function LlmFormRow({
  label,
  htmlFor,
  description,
  labelClassName,
  controlClassName,
  children,
}: {
  label: string
  htmlFor?: string
  description?: string
  labelClassName?: string
  controlClassName?: string
  children: ReactNode
}) {
  const autoId = useId()
  const control = isValidElement<{ id?: string }>(children) ? children : null
  const id = htmlFor ?? control?.props.id ?? autoId
  const associate = Boolean(htmlFor ?? control?.props.id)

  return (
    <>
      {associate ? (
        <label className={cn('llm-lab', labelClassName)} htmlFor={id}>
          {label}
        </label>
      ) : (
        <span className={cn('llm-lab', labelClassName)}>{label}</span>
      )}
      <div className={cn('min-w-0', controlClassName)}>
        {control ? cloneElement(control as ReactElement<{ id?: string }>, { id }) : children}
        {description ? <p className="llm-field-hint">{description}</p> : null}
      </div>
    </>
  )
}
