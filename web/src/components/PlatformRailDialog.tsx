import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { GripVertical } from 'lucide-react'
import type { PlatformRail } from '../../../src/core/manuscript.ts'
import type { StudioLine } from '../../../src/core/ship.ts'
import { railNavGroups, type RailItem } from '../lib/queueAttention.ts'
import { useCopy } from '../lib/locale.tsx'
import { Button } from '../ui/Button.tsx'
import { Checkbox } from '../ui/Checkbox.tsx'
import { DialogPopup, DialogRoot } from '../ui/Dialog.tsx'
import { ChannelMark } from './channelMark.tsx'
import { cn } from '../ui/cn'

function PlatformCheck({
  label,
  checked,
  indeterminate,
  disabled,
  onChange,
}: {
  label: string
  checked: boolean
  indeterminate?: boolean
  disabled: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <Checkbox
      checked={checked}
      indeterminate={indeterminate}
      disabled={disabled}
      onCheckedChange={(next) => onChange(next)}
      aria-label={label}
      className="platform-check"
    />
  )
}

function PlatformRow({
  item,
  visible,
  disabled,
  onVisibleChange,
}: {
  item: RailItem
  visible: boolean
  disabled: boolean
  onVisibleChange: (visible: boolean) => void
}) {
  const platforms = useCopy().settings.platforms
  const sortable = useSortable({ id: item.line, disabled })
  const style = {
    transform: sortable.transform ? `translate3d(0, ${sortable.transform.y}px, 0)` : undefined,
    transition: sortable.transition,
  }

  return (
    <li
      ref={sortable.setNodeRef}
      style={style}
      className={cn('platform-row', !visible && 'is-hidden', sortable.isDragging && 'is-dragging')}
      data-platform={item.line}
    >
      <button
        type="button"
        className="platform-drag"
        title={platforms.drag(item.label)}
        disabled={disabled}
        {...sortable.attributes}
        {...sortable.listeners}
        aria-label={platforms.drag(item.label)}
      >
        <GripVertical className="size-4" aria-hidden />
      </button>
      <ChannelMark channel={item.channel} />
      <span className="platform-row__name">{item.label}</span>
      <PlatformCheck
        label={platforms.show(item.label)}
        checked={visible}
        disabled={disabled}
        onChange={onVisibleChange}
      />
    </li>
  )
}

function PlatformGroup({
  id,
  title,
  items,
  rail,
  disabled,
  onChange,
}: {
  id: string
  title: string
  items: RailItem[]
  rail: PlatformRail
  disabled: boolean
  onChange: (rail: PlatformRail) => void
}) {
  const copy = useCopy()
  const platforms = copy.settings.platforms
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )
  const hidden = new Set(rail.hidden)
  const ids = items.map((item) => item.line)
  const nameOf = (id: unknown) => items.find((item) => item.line === id)?.label ?? String(id)
  const positionOf = (id: unknown) => ids.indexOf(id as StudioLine) + 1
  const announcePosition = (active: unknown, over: unknown) => {
    if (!over) return undefined
    return platforms.moved(nameOf(active), positionOf(over), ids.length)
  }

  function reorder(event: DragEndEvent) {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const lines = items.map((item) => item.line)
    const oldIndex = lines.indexOf(active.id as StudioLine)
    const newIndex = lines.indexOf(over.id as StudioLine)
    if (oldIndex < 0 || newIndex < 0) return
    const start = rail.order.indexOf(lines[0])
    const next = [...rail.order]
    next.splice(start, lines.length, ...arrayMove(lines, oldIndex, newIndex))
    onChange({ ...rail, order: next })
  }

  return (
    <section className="platform-group" aria-labelledby={`platform-group-${id}`}>
      <h3 id={`platform-group-${id}`}>{title}</h3>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCenter}
        onDragEnd={reorder}
        accessibility={{
          screenReaderInstructions: { draggable: platforms.keyboard },
          announcements: {
            onDragStart: ({ active }) => platforms.drag(nameOf(active.id)),
            onDragOver: ({ active, over }) => announcePosition(active.id, over?.id),
            onDragEnd: ({ active, over }) => announcePosition(active.id, over?.id),
            onDragCancel: () => platforms.cancelled,
          },
        }}
      >
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <ul>
            {items.map((item) => (
              <PlatformRow
                key={item.line}
                item={item}
                visible={!hidden.has(item.line)}
                disabled={disabled}
                onVisibleChange={(visible) =>
                  onChange({
                    ...rail,
                    hidden: visible
                      ? rail.hidden.filter((line) => line !== item.line)
                      : [...rail.hidden, item.line],
                  })
                }
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
    </section>
  )
}

export function PlatformRailDialog({
  open,
  onOpenChange,
  items,
  rail,
  disabled,
  error,
  onChange,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  items: RailItem[]
  rail: PlatformRail
  disabled: boolean
  error?: string
  onChange: (rail: PlatformRail) => void
}) {
  const copy = useCopy()
  const platforms = copy.settings.platforms
  const groups = railNavGroups(items, copy.manuscript)
  const hidden = new Set(rail.hidden)
  const shown = items.length - hidden.size
  const allShown = hidden.size === 0
  const indeterminate = shown > 0 && hidden.size > 0

  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      <DialogPopup
        title={platforms.dialogTitle}
        description={platforms.count(shown, items.length)}
        size="sm"
        bodyClassName="flex flex-col"
        footer={
          <Button variant="primary" onClick={() => onOpenChange(false)}>
            {platforms.done}
          </Button>
        }
      >
        <div className="platform-picker">
          <div className="platform-picker__scroll scroll-fade-y">
            <label className="platform-all">
              <span className="platform-row__name">{platforms.selectAll}</span>
              <PlatformCheck
                label={platforms.selectAll}
                checked={allShown}
                indeterminate={indeterminate}
                disabled={disabled}
                onChange={(checked) =>
                  onChange({ ...rail, hidden: checked ? [] : items.map((item) => item.line) })
                }
              />
            </label>
            {groups.map((group) => (
              <PlatformGroup
                key={group.id}
                id={group.id}
                title={group.title ?? group.id}
                items={group.items}
                rail={rail}
                disabled={disabled}
                onChange={onChange}
              />
            ))}
          </div>
          {error ? (
            <p className="settings-form-error platform-picker__error" role="alert">
              {error}
            </p>
          ) : null}
        </div>
      </DialogPopup>
    </DialogRoot>
  )
}
