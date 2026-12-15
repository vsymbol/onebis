import { Menu } from '@base-ui/react/menu'
import { Check } from 'lucide-react'
import type { ReactNode } from 'react'
import { cn } from './cn'

/** 单选菜单行末的勾，只表示当前生效的那一项。 */
export function MenuCheck() {
  return <Check className="menu-check" aria-hidden />
}

export type MenuEntry = {
  value: string
  label: string
  disabled?: boolean
  className?: string
  onClick?: () => void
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
    <Menu.Root>
      <Menu.Trigger
        aria-label={label}
        className="inline-flex h-7.5 items-center justify-center rounded-sm bg-transparent px-2.5 text-xs font-medium text-ink hover:bg-hover"
      >
        {trigger}
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={sideOffset} align={align}>
          <Menu.Popup className="menu-popup">
            {items.map((item) => (
              <Menu.Item
                key={item.value}
                disabled={item.disabled}
                className={cn(
                  'menu-hit cursor-default px-2 py-1.5 text-sm data-[disabled]:text-disabled',
                  item.className,
                )}
                onClick={item.onClick}
              >
                {item.label}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
