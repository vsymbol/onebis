import { Toggle } from '@base-ui/react/toggle'
import { ToggleGroup } from '@base-ui/react/toggle-group'
import { cn } from './cn'

type SegmentedOption = {
  value: string
  label: string
  count?: number
}

export function SegmentedControl({
  value,
  onValueChange,
  options,
  label,
  dense = false,
  fullWidth = false,
  controlsId,
  className,
}: {
  value: string
  onValueChange: (value: string) => void
  options: readonly SegmentedOption[]
  label: string
  dense?: boolean
  fullWidth?: boolean
  controlsId?: string
  className?: string
}) {
  return (
    <div className={cn('seg', fullWidth ? 'seg--fill' : 'seg--inline', dense && 'seg--dense', className)}>
      {/* 等宽分段：对齐 Apple HIG segmented control 与 Material 3 segmented button（段宽 = 容器宽 / 段数）。 */}
      <ToggleGroup
        aria-label={label}
        value={[value]}
        onValueChange={(next) => {
          const picked = next[0]
          if (picked) onValueChange(picked)
        }}
        className="seg__group"
      >
        {options.map((option) => (
          <Toggle key={option.value} value={option.value} aria-controls={controlsId} className="seg__item">
            <span>{option.label}</span>
            {option.count == null ? null : <span className="seg__count">{option.count}</span>}
          </Toggle>
        ))}
      </ToggleGroup>
    </div>
  )
}
