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
import type { ManuscriptKind, PlatformRail } from '../../../src/core/manuscript.ts'
import type { StudioLine } from '../../../src/core/ship.ts'
import { railNavGroups, type RailItem } from '../lib/queueAttention.ts'
import { useCopy } from '../lib/locale.tsx'
import { ChannelMark } from './channelMark.tsx'
import { cn } from '../ui/cn'

function PlatformRow({
  item,
  visible,
  disabled,
  onToggle,
}: {
  item: RailItem
  visible: boolean
  disabled: boolean
  onToggle: () => void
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
      <button
        type="button"
        role="switch"
        className={cn('toggle-switch platform-switch', visible && 'is-on')}
        aria-checked={visible}
        aria-label={platforms.show(item.label)}
        disabled={disabled}
        onClick={onToggle}
      >
        <span className="toggle-switch__thumb" aria-hidden />
      </button>
    </li>
  )
}

function PlatformGroup({
  kind,
  items,
  rail,
  disabled,
  onChange,
}: {
  kind: ManuscriptKind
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
    <section className="platform-group" aria-labelledby={`platform-group-${kind}`}>
      <h3 id={`platform-group-${kind}`}>{copy.manuscript[kind]}</h3>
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
                onToggle={() =>
                  onChange({
                    ...rail,
                    hidden: hidden.has(item.line)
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

export function PlatformRailSettings({
  items,
  rail,
  disabled,
  onChange,
}: {
  items: RailItem[]
  rail: PlatformRail
  disabled: boolean
  onChange: (rail: PlatformRail) => void
}) {
  const copy = useCopy()
  const groups = railNavGroups(items, copy.manuscript)
  return (
    <div className="platform-settings">
      <p className="settings-row__desc platform-settings__description">
        {copy.settings.platforms.description}
      </p>
      {groups.map((group) => (
        <PlatformGroup
          key={group.id}
          kind={group.id as ManuscriptKind}
          items={group.items}
          rail={rail}
          disabled={disabled}
          onChange={onChange}
        />
      ))}
    </div>
  )
}
