import { Menu } from '@base-ui/react/menu'
import { DESK_MARK } from '../components/deskMarks.tsx'
import type { ReactNode } from 'react'
import { cn } from './cn'

/** 菜单行的共用外观。悬停、键盘指向、聚焦和按压都由 .menu-hit 的基础设施统一处理。 */
const MENU_ITEM_CLASS = 'menu-hit cursor-default px-2 py-1.5 text-sm data-[disabled]:text-disabled'

/** 单选菜单行末的勾，只表示当前生效的那一项。 */
export function MenuCheck() {
  return <DESK_MARK.check className="menu-check" aria-hidden />
}

export type MenuEntry = {
  value: string
  label: string
  disabled?: boolean
  className?: string
  onClick?: () => void
}

/** 菜单浮层：定位层、玻璃外框与列表行圆角只在 .menu-popup 与 overlay-positioner 里定义。 */
export function MenuShell({
  trigger,
  label,
  popupClassName,
  align = 'end',
  sideOffset = 6,
  children,
}: {
  trigger: ReactNode
  label?: string
  popupClassName?: string
  align?: 'start' | 'center' | 'end'
  sideOffset?: number
  children: ReactNode
}) {
  return (
    <Menu.Root>
      {trigger}
      <Menu.Portal>
        <Menu.Positioner sideOffset={sideOffset} align={align} className="overlay-positioner">
          <Menu.Popup className={cn('menu-popup', popupClassName)} aria-label={label}>
            {children}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}

/** 菜单命令行。图标、文字和末尾的勾都由调用方按内容补齐。 */
export function MenuItem({
  children,
  className,
  disabled,
  onClick,
}: {
  children: ReactNode
  className?: string
  disabled?: boolean
  onClick?: () => void
}) {
  return (
    <Menu.Item className={cn(MENU_ITEM_CLASS, className)} disabled={disabled} onClick={onClick}>
      {children}
    </Menu.Item>
  )
}

/** 单选菜单行：当前项只靠行末的勾表示，悬停和键盘指向沿用 .menu-hit 的外描线框。 */
export function MenuChoiceItem({
  children,
  className,
  disabled,
  selected,
  onClick,
}: {
  children: ReactNode
  className?: string
  disabled?: boolean
  selected: boolean
  onClick?: () => void
}) {
  return (
    <Menu.Item
      className={cn(MENU_ITEM_CLASS, 'menu-choice', className)}
      disabled={disabled}
      aria-checked={selected}
      onClick={onClick}
    >
      {children}
      {selected ? <MenuCheck /> : null}
    </Menu.Item>
  )
}

export function ActionMenu({
  trigger,
  label,
  items,
  align = 'start',
  sideOffset = 6,
}: {
  trigger: ReactNode
  label: string
  items: readonly MenuEntry[]
  align?: 'start' | 'center' | 'end'
  sideOffset?: number
}) {
  return (
    <MenuShell
      trigger={
        <Menu.Trigger
          aria-label={label}
          className="button-bare inline-flex h-7.5 items-center justify-center rounded-track px-2.5 text-xs font-medium text-ink"
        >
          {trigger}
        </Menu.Trigger>
      }
      label={label}
      align={align}
      sideOffset={sideOffset}
    >
      {items.map((item) => (
        <MenuItem
          key={item.value}
          disabled={item.disabled}
          className={item.className}
          onClick={item.onClick}
        >
          {item.label}
        </MenuItem>
      ))}
    </MenuShell>
  )
}