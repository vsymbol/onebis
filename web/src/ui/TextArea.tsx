import { Field } from '@base-ui/react/field'
import type { ComponentProps } from 'react'
import { cn } from './cn'

export function TextArea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <Field.Control
      render={
        <textarea
          className={cn(
            'field-sizing-content min-h-20 w-full resize-none rounded-track border border-line-strong bg-surface px-2.5 py-2 text-base text-ink placeholder:text-faint disabled:border-disabled-container disabled:text-disabled disabled:bg-surface',
            className,
          )}
          {...props}
        />
      }
    />
  )
}
