import { Input as BaseInput } from '@base-ui/react/input'
import type { ComponentProps } from 'react'
import { cn } from './cn'

type InputProps = Omit<ComponentProps<typeof BaseInput>, 'className'> & {
  className?: string
  fill?: boolean
}

export function Input({ className, fill = true, ...props }: InputProps) {
  return (
    <BaseInput
      className={cn(
        'h-9 rounded-track border border-line-strong bg-surface px-2.5 text-base font-normal text-ink placeholder:text-faint disabled:border-disabled-container disabled:text-disabled disabled:bg-surface',
        fill && 'w-full',
        className,
      )}
      {...props}
    />
  )
}
