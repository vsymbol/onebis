import { Input as BaseInput } from '@base-ui/react/input'
import type { ComponentProps } from 'react'
import { cn } from './cn'

/** 文本输入与文本域共用的字段皮肤；颜色和状态只在主题令牌里定义。 */
export const fieldControlClass =
  'rounded-track border border-transparent bg-control-field px-2.5 text-base text-ink placeholder:text-faint hover:bg-control-field-hover focus:bg-surface disabled:border-transparent disabled:text-disabled disabled:bg-disabled-container'

type InputProps = Omit<ComponentProps<typeof BaseInput>, 'className'> & {
  className?: string
  fill?: boolean
}

export function Input({ className, fill = true, ...props }: InputProps) {
  return <BaseInput className={cn(fieldControlClass, 'h-9 font-normal', fill && 'w-full', className)} {...props} />
}
