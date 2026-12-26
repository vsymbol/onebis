import { Select } from '@base-ui/react/select'
import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import { MenuCheck } from './Menu'
import { cn } from './cn'

export function SelectMenu({
  id,
  value,
  onValueChange,
  options,
  label,
  disabled,
  onOpenChange,
  side = 'bottom',
  align = 'start',
  className,
  leading,
  title,
  dataEdit,
}: {
  id?: string
  value: string
  onValueChange: (value: string) => void
  options: readonly { value: string; label: string; disabled?: boolean }[]
  label: string
  disabled?: boolean
  onOpenChange?: (open: boolean) => void
  side?: 'top' | 'bottom' | 'left' | 'right'
  align?: 'start' | 'center' | 'end'
  className?: string
  leading?: ReactNode
  title?: string
  dataEdit?: string
}) {
  return (
    <Select.Root
      items={options}
      value={value}
      onValueChange={(next) => onValueChange(next ?? value)}
      onOpenChange={onOpenChange}
      disabled={disabled}
    >
      <Select.Trigger id={id} aria-label={label} title={title} data-edit={dataEdit} className={cn('select-menu-trigger', className)}>
        {leading}
        <Select.Value className="select-menu-value" />
        <Select.Icon className="select-menu-caret" aria-hidden>
          <ChevronDown />
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner side={side} align={align} sideOffset={6} alignItemWithTrigger={false} className="overlay-positioner">
          <Select.Popup className="menu-popup">
            <Select.List>
              {options.map((option) => (
                <Select.Item
                  key={option.value}
                  value={option.value}
                  disabled={option.disabled}
                  className="menu-hit menu-choice px-2 py-1.5 text-sm"
                >
                  <Select.ItemText>{option.label}</Select.ItemText>
                  <Select.ItemIndicator className="menu-check-slot">
                    <MenuCheck />
                  </Select.ItemIndicator>
                </Select.Item>
              ))}
            </Select.List>
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  )
}
