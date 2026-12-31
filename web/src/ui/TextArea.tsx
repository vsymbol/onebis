import { Field } from '@base-ui/react/field'
import type { ComponentProps } from 'react'
import { cn } from './cn'
import { fieldControlClass } from './Input'

export function TextArea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <Field.Control
      render={
        <textarea
          className={cn(fieldControlClass, 'field-sizing-content min-h-20 w-full resize-none py-2', className)}
          {...props}
        />
      }
    />
  )
}
