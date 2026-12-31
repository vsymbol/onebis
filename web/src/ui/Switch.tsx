import type { ComponentProps } from 'react'
import { cn } from './cn'

type SwitchProps = Omit<ComponentProps<'button'>, 'role' | 'type' | 'aria-checked'> & {
  checked: boolean
}

/** 全站唯一开关原件：role=switch、aria-checked 与开态操作色由这一处提供。 */
export function Switch({ checked, className, ...props }: SwitchProps) {
  return (
    <button
      {...props}
      type="button"
      role="switch"
      aria-checked={checked}
      className={cn('control-switch', className)}
    >
      <span className="control-switch__thumb" aria-hidden="true" />
    </button>
  )
}
