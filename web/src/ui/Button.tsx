import { Button as BaseButton } from '@base-ui/react/button'
import type { ComponentProps } from 'react'
import { cn } from './cn'

const filledDisabled =
  'disabled:border-line disabled:bg-transparent disabled:text-disabled disabled:hover:bg-transparent'
const textDisabled = 'disabled:text-disabled disabled:hover:bg-transparent'
const bareBase = `button-bare border border-transparent ${textDisabled}`

const VARIANT = {
  primary: `border border-transparent bg-accent text-on-accent hover:bg-accent/90 ${filledDisabled}`,
  secondary: `border border-line-strong bg-surface text-ink hover:bg-hover ${filledDisabled}`,
  ghost: `border border-transparent bg-transparent text-ink-2 hover:bg-hover hover:text-ink ${textDisabled}`,
  /** 卡片工具条这类只描悬停框的按钮：悬停不铺底色，轮廓由 components.css 统一绘制。 */
  bare: `${bareBase} text-ink-2 hover:text-ink`,
  /** 危险动作沿用同一套悬停描线，不铺底色，只用警示色区分。 */
  bareDanger: `${bareBase} text-danger hover:text-danger`,
  danger: `border border-transparent bg-transparent text-danger hover:bg-hover ${textDisabled}`,
} as const

const SIZE = {
  sm: 'h-6.5 rounded-mark px-2.5 text-xs',
  md: 'h-7.5 rounded-sm px-3 text-sm',
} as const

/** 按压与松手分层：底色/描边走 effects fast，scale 松手走 expressive fast、按下走 press；与触感层共用 --press-scale / --press-damp。 */
export const controlMotion =
  'duration-(--duration-exp-fast) ease-(--ease-exp-fast) active:scale-97 active:duration-(--duration-press) active:ease-press motion-reduce:active:scale-100'

export type ButtonVariant = keyof typeof VARIANT
export type ButtonSize = keyof typeof SIZE

function sizeClass(size: ButtonSize, className?: string) {
  const passed = className?.split(/\s+/) ?? []
  const overrides = (pattern: RegExp) => passed.some((token) => pattern.test(token))
  return SIZE[size]
    .split(/\s+/)
    .filter((token) => {
      if (/^h-/.test(token) && overrides(/^!?h-/)) return false
      if (/^px-/.test(token) && overrides(/^!?px-/)) return false
      if (/^rounded-/.test(token) && overrides(/^!?rounded-/)) return false
      return true
    })
    .join(' ')
}

export function buttonClass(variant: ButtonVariant = 'secondary', size: ButtonSize = 'md', className?: string) {
  return cn(
    'inline-flex items-center justify-center gap-1 font-medium whitespace-nowrap transition-[color,background-color,scale,box-shadow] disabled:active:scale-100',
    controlMotion,
    VARIANT[variant],
    sizeClass(size, className),
    className,
  )
}

type ButtonProps = Omit<ComponentProps<typeof BaseButton>, 'className'> & {
  className?: string
  variant?: ButtonVariant
  size?: ButtonSize
}

export function Button({ variant = 'secondary', size = 'md', className, type, ...props }: ButtonProps) {
  return <BaseButton type={type ?? 'button'} className={buttonClass(variant, size, className)} {...props} />
}
