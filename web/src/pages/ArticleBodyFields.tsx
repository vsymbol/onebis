import {
  Children,
  cloneElement,
  isValidElement,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type MutableRefObject,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from 'react'
import { defaultRangeExtractor, useVirtualizer } from '@tanstack/react-virtual'
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from '@dnd-kit/core'
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { Menu } from '@base-ui/react/menu'
import { diffBlockChanges, hasFigureImage, type Block, type FigureRecord } from '../../../src/core/blocks.ts'
import type { ImagePixelSize } from '../../../src/core/imageSize.ts'
import {
  BODY_CONVERT_OPTIONS,
  BODY_INSERT_OPTIONS,
  bodySlots,
  brickOf,
  clearOnlySlotHint,
  convertBlockType,
  convertibleText,
  insertAfterBodySlot,
  moveBlockRangeTo,
  removeBodySlot,
  toggleYellowBrick,
  type BrickName,
  type InsertableType,
} from '../../../src/core/bodyList.ts'
import { BRICK_LABEL } from '../../../src/core/preview.ts'
import { isOverlayBlur } from '../components/LeaveDirty.tsx'
import { useAiDraftSession } from '../lib/aiDraft.ts'
import { isStudioModalOpen } from '../lib/modalOpen.ts'
import { useFindBarOpen } from '../lib/findBar.ts'
import { moveBlockKeyDirection } from '../lib/listKeys.ts'
import { notePointerDrag } from '../lib/settleShift.ts'
import { LlmFieldWrite } from '../components/LlmFieldWrite.tsx'
import { DESK_MARK } from '../components/deskMarks.tsx'
import { MODULE_MARK } from '../components/moduleMarks.tsx'
import { TOOL_MARK } from '../components/toolMarks.tsx'
import { FieldCard } from '../editor/FieldCard.tsx'
import { alignEditToPreview, focusEdit, holdPreviewPosition, keepId, placeEdit, type BodyApi } from '../editor/previewSync.ts'
import { MarkedField } from '../editor/MarkedField.tsx'
import { Button } from '../ui/Button'
import { MenuChoiceItem, MenuItem, MenuShell } from '../ui/Menu'
import { Tip } from '../ui/Tooltip'
import { IMAGE_ACCEPT, ImageField, ImageNoteField } from '../components/ImageField.tsx'
import { copyArticleFigure } from '../lib/imageCopy.ts'
import type { StudioCopy } from '../lib/copy/index.ts'
import {
  LAYOUT_LABEL,
  ROLE_LABEL,
  bodyFieldMarks,
  openingLeadIndex,
  promptFieldName,
  displayKind,
  fieldHits,
  neighborHits,
  writeFieldName,
  writeFieldPreferenceKey,
  type FieldMark,
} from '../lib/labels.ts'
import { useCopy, useLocale } from '../lib/locale.tsx'

type BodyRow = {
  block: Block
  index: number
  slot: string
  slotAt: number
  slotCount: number
}

type BodyCardGroup = {
  key: string
  name: string
  styleName: string | null
  kind: string
  tone: 'head' | 'paragraph' | 'yellow' | 'figure' | 'gray'
  rows: BodyRow[]
}

export type BodyIssue = { anchor?: string; message: string }

/** 窗口化只覆盖正文卡片，行距与章节额外上间距跟 `.body-edit` 的排版保持同值。 */
const ROW_GAP = 16
const EXTRA_TOP: Record<string, number> = { section: 24, heading: 8 }
/** 单行正文卡片初始估算高度（px），实际高度由虚拟列表测量校正；行距另算。 */
const ESTIMATED_ROW = 57
/** 拖动时多留几行，落点能落进已挂载的卡片。 */
const OVERSCAN_IDLE = 4
const OVERSCAN_DRAG = 12

type ScrollMark = { index: number; offset: number }

function markKey(key: string): string {
  return `${key}:body`
}

/** 正文的落地位置按「顶部卡片下标 + 相对滚动区上沿的偏移」记，换稿和刷新都能对回同一张卡。 */
function readMark(key: string): ScrollMark | null {
  try {
    const raw = sessionStorage.getItem(markKey(key))
    if (!raw) return null
    const value: unknown = JSON.parse(raw)
    if (!value || typeof value !== 'object') return null
    const mark = value as Partial<ScrollMark>
    if (!Number.isInteger(mark.index) || typeof mark.offset !== 'number') return null
    return { index: mark.index as number, offset: mark.offset }
  } catch {
    return null
  }
}

function writeMark(key: string, mark: ScrollMark): void {
  try {
    sessionStorage.setItem(markKey(key), JSON.stringify(mark))
  } catch {
    // 会话存储满了就只丢这次记忆，不影响编辑。
  }
}

function ModuleMenuItem({
  type,
  label,
  selected,
  onPick,
}: {
  type: InsertableType
  label: string
  /** 转换菜单里标出当前类型；插入菜单没有选中项。 */
  selected?: boolean
  onPick: (type: InsertableType) => void
}) {
  const Icon = MODULE_MARK[type]
  const row = (
    <>
      <Icon className="size-4" />
      <span>{label}</span>
    </>
  )
  if (selected == null) return <MenuItem onClick={() => onPick(type)}>{row}</MenuItem>
  return (
    <MenuChoiceItem selected={selected} onClick={() => onPick(type)}>
      {row}
    </MenuChoiceItem>
  )
}

export const ArticleBodyFields = memo(function ArticleBodyFields({
  line,
  articleId,
  blocks,
  locked,
  write,
  issues,
  onChange,
  onSeek,
  onZoom,
  onCommit,
  onJump,
  savedAnchor,
  focusAnchor,
  imageSizes,
  generated,
  onGenerated,
  scrollRef,
  bodyApiRef,
  scrollSaveKey,
}: {
  line: string
  articleId: string
  blocks: Block[]
  locked: boolean
  write?: { stage: string }
  issues?: BodyIssue[]
  onChange: (blocks: Block[], reason?: 'edit' | 'structure', focus?: string) => void
  onSeek: (anchor: string) => void
  onZoom: (src: string) => void
  onCommit: (anchor: string) => void
  onJump?: (anchor: string) => void
  savedAnchor: string
  /** 当前聚焦字段的锚点；窗口化时让这张卡留在渲染范围里，滚远也不卸下焦点。 */
  focusAnchor?: string
  imageSizes?: Readonly<Record<string, ImagePixelSize>>
  generated?: readonly string[]
  onGenerated?: (text: string) => void
  /** 传滚动区才窗口化；单测静态渲染没有滚动区，照旧整篇输出。 */
  scrollRef?: RefObject<HTMLElement | null>
  /** 目录、检查与结构编辑的跳转借这个接口找卡片。 */
  bodyApiRef?: MutableRefObject<BodyApi | null>
  /** 会话内记住正文落地位置；不传就不记。 */
  scrollSaveKey?: string
}) {
  const copy = useCopy()
  const marks = useMemo(() => bodyFieldMarks(blocks), [blocks])
  const lead = useMemo(() => openingLeadIndex(blocks), [blocks])
  const hits = useMemo(() => fieldHits(blocks), [blocks])
  const cards = useMemo(() => groupCards(bodyRows(blocks), marks), [blocks, marks])
  const groups = useMemo(() => moveGroups(cards), [cards])
  const issueTexts = useMemo(() => {
    const map = new Map<string, string>()
    for (const issue of issues ?? []) {
      if (!issue.anchor) continue
      const current = map.get(issue.anchor)
      map.set(issue.anchor, current ? `${current} ${issue.message}` : issue.message)
    }
    return map
  }, [issues])
  // 卡片身份一次性按文档顺序编号：窗口化时也只有挂载的行会渲染，编号仍需覆盖全篇。
  const keeps = useMemo(() => cards.map((card) => keepId(card.rows[0].block)), [cards])
  const findOpen = useFindBarOpen()
  const virtualized = Boolean(scrollRef) && !findOpen
  const initialMark = useMemo(() => (scrollSaveKey ? readMark(scrollSaveKey) : null), [scrollSaveKey])
  const listRef = useRef<HTMLDivElement>(null)
  const [scrollMargin, setScrollMargin] = useState(0)
  const [dragging, setDragging] = useState(false)
  const [arriving, setArriving] = useState<ReadonlySet<number>>(() => new Set())
  const [updated, setUpdated] = useState<Readonly<Record<number, number>>>({})
  const arrivingRef = useRef<Set<number>>(new Set())
  const arrivingTimersRef = useRef<Map<number, number>>(new Map())
  const previousBlocksRef = useRef<{ key: string; blocks: Block[] } | null>(null)
  const updateTokenRef = useRef(0)
  const followTailRef = useRef(true)
  const aiRunning = useAiDraftSession(line, articleId)?.phase === 'running'
  const cardsRef = useRef(cards)
  cardsRef.current = cards
  const onSeekRef = useRef(onSeek)
  onSeekRef.current = onSeek
  const pendingRevealRef = useRef<{
    anchor: string
    mode: 'start' | 'nearest' | 'align'
    hit?: HTMLElement | null
    release?: () => void
  } | null>(null)
  const pendingRestoreRef = useRef<{
    index: number
    offset: number
    tries: number
  } | null>(null)
  const restoredKeyRef = useRef<string | null>(null)

  const indexOfAnchor = useCallback((anchor: string): number => {
    const at = Number.parseInt(anchor, 10)
    if (!Number.isInteger(at)) return -1
    return cardsRef.current.findIndex((card) => card.rows.some((row) => row.index === at))
  }, [])

  // 聚焦字段所在的卡片始终留在渲染范围里：滚出视口也不卸下，焦点和右栏外框才不会掉。
  // 虚拟器按 rangeExtractor 的引用记忆渲染范围，所以这个函数要随 focusIndex 换引用。
  const focusIndex = focusAnchor ? indexOfAnchor(focusAnchor) : -1
  const rangeExtractor = useCallback(
    (range: Parameters<typeof defaultRangeExtractor>[0]) => {
      const next = defaultRangeExtractor(range)
      if (focusIndex < 0 || focusIndex >= range.count) return next
      if (focusIndex >= next[0] && focusIndex <= next[next.length - 1]) return next
      return focusIndex < next[0] ? [focusIndex, ...next] : [...next, focusIndex]
    },
    [focusIndex],
  )

  const blocksRef = useRef(blocks)
  blocksRef.current = blocks
  const groupsRef = useRef(groups)
  groupsRef.current = groups
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange
  const onCommitRef = useRef(onCommit)
  onCommitRef.current = onCommit
  const lockedRef = useRef(locked)
  lockedRef.current = locked
  const moveGroupRef = useRef<(groupIndex: number, direction: -1 | 1) => void>(() => {})
  moveGroupRef.current = moveGroup

  // 结构操作的回调保持稳定：内容一律从 ref 读取，卡片层 memo 才能真正跳过无关重渲染。
  const replaceBlock = useCallback((index: number, block: Block) => {
    onChangeRef.current(blocksRef.current.map((item, i) => (i === index ? block : item)))
  }, [])

  const removeAt = useCallback((index: number, slot: string) => {
    const { blocks: next, focus } = removeBodySlot(blocksRef.current, index, slot)
    if (next === blocksRef.current) return
    onChangeRef.current(next, 'structure', focus)
    onCommitRef.current(focus)
  }, [])

  const insertAfter = useCallback((index: number, type: InsertableType, slot = '') => {
    const { blocks: next, focus } = insertAfterBodySlot(blocksRef.current, index, slot, type)
    onChangeRef.current(next, 'structure', focus)
    onCommitRef.current(focus)
  }, [])

  const convertAt = useCallback((index: number, type: InsertableType) => {
    const block = blocksRef.current[index]
    if (!block) return
    const next = convertBlockType(block, type)
    if (!next) return
    const focus = type === 'term' ? `${index}.text` : type === 'steps' ? `${index}.i0` : String(index)
    onChangeRef.current(
      blocksRef.current.map((item, i) => (i === index ? next : item)),
      'structure',
      focus,
    )
    onCommitRef.current(focus)
  }, [])

  const setStepsOrdered = useCallback(
    (index: number, ordered: boolean) => {
      const block = blocksRef.current[index]
      if (!block || block.type !== 'steps' || (block.ordered !== false) === ordered) return
      replaceBlock(index, { ...block, ordered })
    },
    [replaceBlock],
  )

  function moveGroup(groupIndex: number, direction: -1 | 1) {
    const group = groupsRef.current[groupIndex]
    const neighbor = groupsRef.current[groupIndex + direction]
    if (!group || !neighbor) return
    // 相邻搬移与整段交换等价，统一走 splice 搬移这一条路径。
    const targetIndex = direction === 1 ? neighbor.end + 1 : neighbor.start
    const { blocks: next, focus } = moveBlockRangeTo(blocksRef.current, group.start, group.end, targetIndex)
    if (next === blocksRef.current) return
    onChangeRef.current(next, 'structure', focus)
    onCommitRef.current(focus)
  }

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const match = /^g(\d+)$/.exec(String(active.id))
    const overMatch = /^g(\d+)$/.exec(String(over.id))
    if (!match || !overMatch) return
    const from = Number(match[1])
    const to = Number(overMatch[1])
    if (from === to) return
    const group = groupsRef.current[from]
    const neighbor = groupsRef.current[to]
    if (!group || !neighbor) return
    const targetIndex = to > from ? neighbor.end + 1 : neighbor.start
    const { blocks: next, focus } = moveBlockRangeTo(blocksRef.current, group.start, group.end, targetIndex)
    if (next === blocksRef.current) return
    notePointerDrag()
    onChangeRef.current(next, 'structure', focus)
    onCommitRef.current(focus)
  }, [])

  // ⌃⇧↑/↓ 移动光标所在卡片（Google Docs/Notion 同款键族）。锚点取自当前焦点字段。
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const dir = moveBlockKeyDirection(e)
      if (!dir) return
      if (isOverlayBlur()) return
      if (isStudioModalOpen()) return
      if (lockedRef.current) return
      const active = document.activeElement
      const el = active instanceof HTMLElement ? active.closest('[data-edit]') : null
      if (!el) return
      const anchor = el.getAttribute('data-edit') ?? ''
      const index = Number.parseInt(anchor, 10)
      if (!Number.isInteger(index)) return
      const groupIndex = groupsRef.current.findIndex((group) => index >= group.start && index <= group.end)
      if (groupIndex < 0) return
      e.preventDefault()
      e.stopPropagation()
      moveGroupRef.current(groupIndex, dir)
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
    // 组、锁定与操作回调都通过 ref 读取，监听只挂一次。
  }, [])

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }))
  const sortableIds = useMemo(() => groups.map((_, groupIndex) => `g${groupIndex}`), [groups])

  const findScroller = useCallback(
    () => listRef.current?.closest<HTMLElement>('.ship-scroll') ?? scrollRef?.current ?? null,
    [scrollRef],
  )

  const virtualizer = useVirtualizer({
    count: cards.length,
    enabled: virtualized,
    // 祖先的 ref 在子组件布局阶段还没挂上；自己的列表节点已挂，从它往上找滚动区。
    getScrollElement: findScroller,
    estimateSize: () => ESTIMATED_ROW,
    gap: ROW_GAP,
    overscan: dragging ? OVERSCAN_DRAG : OVERSCAN_IDLE,
    scrollMargin,
    // 保存回写会换掉 block 对象，身份编号跟着变；行 key 只认文档位置，避免整篇重挂。
    getItemKey: (index) => cards[index]?.key ?? index,
    rangeExtractor,
    initialOffset: initialMark ? initialMark.index * (ESTIMATED_ROW + ROW_GAP) + initialMark.offset : 0,
  })
  // 监听器只挂一次，保存时从 ref 读最新测量值，避免因测量数组变化反复解绑重挂。
  const virtualizerRef = useRef(virtualizer)
  virtualizerRef.current = virtualizer

  useEffect(() => () => {
    for (const timer of arrivingTimersRef.current.values()) window.clearTimeout(timer)
    arrivingTimersRef.current.clear()
  }, [])

  // 流式写回时默认跟随最新内容；用户向上滚动离开底部后停止跟随，回到底部再恢复。
  useEffect(() => {
    const scroller = findScroller()
    if (!scroller) return
    const sync = () => {
      followTailRef.current = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80
    }
    sync()
    scroller.addEventListener('scroll', sync, { passive: true })
    return () => scroller.removeEventListener('scroll', sync)
  }, [findScroller, virtualized, articleId])

  // 远端追加段落时新卡片淡入上移；改写已有段落时只闪一次更新提示；窗口化滚出不重播。
  useLayoutEffect(() => {
    const key = `${line}:${articleId}`
    const previous = previousBlocksRef.current
    previousBlocksRef.current = { key, blocks }
    const clearArriving = () => {
      for (const timer of arrivingTimersRef.current.values()) window.clearTimeout(timer)
      arrivingTimersRef.current.clear()
      if (arrivingRef.current.size === 0) return
      arrivingRef.current.clear()
      setArriving(new Set<number>())
    }
    if (!aiRunning || !previous || previous.key !== key) {
      if (!previous || previous.key !== key) followTailRef.current = true
      clearArriving()
      setUpdated((current) => (Object.keys(current).length ? {} : current))
      return
    }
    const changes = diffBlockChanges(previous.blocks, blocks)
    if (changes.arrived.length === 0 && changes.updated.length === 0) return
    let changed = false
    for (const index of changes.arrived) {
      if (arrivingRef.current.has(index)) continue
      arrivingRef.current.add(index)
      changed = true
      const timer = window.setTimeout(() => {
        arrivingTimersRef.current.delete(index)
        arrivingRef.current.delete(index)
        setArriving(new Set(arrivingRef.current))
      }, 1000)
      arrivingTimersRef.current.set(index, timer)
    }
    if (changed) setArriving(new Set(arrivingRef.current))
    if (changes.updated.length > 0) {
      updateTokenRef.current += 1
      const token = updateTokenRef.current
      setUpdated((current) => {
        const next = { ...current }
        for (const index of changes.updated) next[index] = token
        return next
      })
    }
    if (!followTailRef.current || changes.arrived.length === 0) return
    const targetIndex = blocks.length - 1
    const cardIndex = cards.findIndex((card) => card.rows[0]?.index === targetIndex)
    if (cardIndex < 0) return
    if (virtualized) {
      requestAnimationFrame(() => virtualizer.scrollToIndex(cardIndex, { align: 'end', behavior: 'smooth' }))
      return
    }
    const scroller = findScroller()
    const keep = keeps[cardIndex]
    const target = keep && scroller
      ? scroller.querySelector<HTMLElement>(`[data-keep="${CSS.escape(keep)}"]`)
      : null
    target?.scrollIntoView({ block: 'end', behavior: 'smooth' })
  }, [line, articleId, blocks, cards, keeps, virtualized, virtualizer, findScroller, aiRunning])

  // 量一次正文列表相对滚动区内容起点的偏移；滚动与上方内容尺寸变化后再校。
  useLayoutEffect(() => {
    if (!virtualized) return
    const scroller = findScroller()
    const list = listRef.current
    if (!scroller || !list) return
    let frame = 0
    const measure = () => {
      frame = 0
      const next = list.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
      setScrollMargin((prev) => (Math.abs(prev - next) < 0.5 ? prev : next))
    }
    measure()
    const onScroll = () => {
      if (frame) return
      frame = requestAnimationFrame(measure)
    }
    scroller.addEventListener('scroll', onScroll, { passive: true })
    const observer = new ResizeObserver(measure)
    if (list.parentElement) observer.observe(list.parentElement)
    observer.observe(scroller)
    return () => {
      scroller.removeEventListener('scroll', onScroll)
      observer.disconnect()
      if (frame) cancelAnimationFrame(frame)
    }
  }, [virtualized, findScroller, cards.length])

  // 刷新或换稿后按上次的顶部卡片回位；先滚到卡片下沿，再按真实落点校正偏移。
  useLayoutEffect(() => {
    if (!virtualized || !scrollSaveKey) return
    if (restoredKeyRef.current === scrollSaveKey) return
    const scroller = findScroller()
    if (!scroller || !virtualizer.scrollElement) return
    restoredKeyRef.current = scrollSaveKey
    pendingRevealRef.current = null
    const mark = initialMark
    if (!mark || cards.length === 0) return
    const index = Math.min(Math.max(mark.index, 0), cards.length - 1)
    pendingRestoreRef.current = { index, offset: mark.offset, tries: 0 }
    virtualizer.scrollToIndex(index, { align: 'start' })
  }, [virtualized, scrollSaveKey, findScroller, virtualizer, cards.length, initialMark])

  // 估算高度会让 scrollToIndex 偏几行；等目标行挂载后按它的实际位置再校，直到误差在半像素内。
  useLayoutEffect(() => {
    const pending = pendingRestoreRef.current
    if (!pending) return
    const scroller = findScroller()
    const list = listRef.current
    if (!scroller || !list) return
    const slot = list.querySelector<HTMLElement>(`[data-index="${pending.index}"]`)
    if (!slot) return
    const delta = slot.getBoundingClientRect().top - scroller.getBoundingClientRect().top - pending.offset
    if (Math.abs(delta) <= 0.5 || pending.tries >= 8) {
      pendingRestoreRef.current = null
      return
    }
    pending.tries += 1
    scroller.scrollTop += delta
  })

  // 滚动停下时记下顶部卡片与相对偏移；刷新前再同步补一次。
  useLayoutEffect(() => {
    if (!virtualized || !scrollSaveKey) return
    const scroller = findScroller()
    if (!scroller) return
    let timer = 0
    const save = () => {
      timer = 0
      const list = listRef.current
      if (!list) return
      const base = list.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
      const top = scroller.scrollTop
      const cache = virtualizerRef.current.measurementsCache
      for (let index = 0; index < cache.length; index += 1) {
        const start = cache[index].start - virtualizerRef.current.options.scrollMargin + base
        if (start + cache[index].size > top + 1) {
          writeMark(scrollSaveKey, { index, offset: start - top })
          return
        }
      }
    }
    const schedule = () => {
      if (!timer) timer = window.setTimeout(save, 180)
    }
    scroller.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('pagehide', save)
    return () => {
      scroller.removeEventListener('scroll', schedule)
      window.removeEventListener('pagehide', save)
      window.clearTimeout(timer)
    }
  }, [virtualized, scrollSaveKey, findScroller])

  /** 把锚点所在的卡片带进渲染范围。align 时右栏不动，卡片挂上后再按它的顶边对齐。 */
  const reveal = useCallback(
    (anchor: string, mode: 'start' | 'nearest' | 'align' = 'start', hit?: HTMLElement | null): boolean => {
      if (!virtualized) return false
      const root = findScroller()
      const index = indexOfAnchor(anchor)
      if (!root || index < 0) return false
      const field = root.querySelector(`[data-edit="${CSS.escape(anchor)}"]`)
      if (mode === 'align') {
        if (field instanceof HTMLElement) return false
        const previous = pendingRevealRef.current
        if (previous?.mode === 'align') previous.release?.()
        const release = holdPreviewPosition()
        virtualizer.scrollToIndex(index, { align: 'auto' })
        pendingRevealRef.current = { anchor, mode, hit: hit ?? null, release }
        return true
      }
      if (field instanceof HTMLElement) {
        if (mode === 'start') focusEdit(root, anchor)
        else placeEdit(root, anchor)
        onSeekRef.current(anchor)
        return true
      }
      virtualizer.scrollToIndex(index, {
        align: mode === 'start' ? 'start' : 'auto',
      })
      pendingRevealRef.current = { anchor, mode }
      return true
    },
    [virtualized, findScroller, indexOfAnchor, virtualizer],
  )

  const anchorTop = useCallback(
    (anchor: string): number | null => {
      if (!virtualized) return null
      const index = indexOfAnchor(anchor)
      const list = listRef.current
      const scroller = findScroller()
      const virtual = virtualizerRef.current
      if (index < 0 || !list || !scroller) return null
      const item = virtual.measurementsCache[index]
      if (!item) return null
      // 与滚动位置记忆同一套基准：卡片槽顶 + 滚动区到列表的偏移；章节卡的额外上间距在槽内。
      const base = list.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop
      const extra = index > 0 ? (EXTRA_TOP[cardsRef.current[index]?.kind ?? ''] ?? 0) : 0
      return item.start - virtual.options.scrollMargin + base + extra
    },
    [virtualized, indexOfAnchor, findScroller],
  )

  useLayoutEffect(() => {
    if (!bodyApiRef) return
    bodyApiRef.current = { reveal, anchorTop }
    return () => {
      bodyApiRef.current = null
    }
  }, [bodyApiRef, reveal, anchorTop])

  useEffect(
    () => () => {
      const pending = pendingRevealRef.current
      if (pending?.mode !== 'align') return
      pendingRevealRef.current = null
      pending.release?.()
    },
    [],
  )

  // scrollToIndex 之后卡片才挂载。等到它出现，再按同一套语义聚焦。右栏点选只对齐中栏，不带动预览。
  useLayoutEffect(() => {
    const pending = pendingRevealRef.current
    if (!pending) return
    const root = findScroller()
    if (!root) return
    const field = root.querySelector(`[data-edit="${CSS.escape(pending.anchor)}"]`)
    if (!(field instanceof HTMLElement)) return
    pendingRevealRef.current = null
    if (pending.mode === 'align') {
      alignEditToPreview(root, pending.anchor, pending.hit ?? null)
      pending.release?.()
      return
    }
    if (pending.mode === 'start') focusEdit(root, pending.anchor)
    else placeEdit(root, pending.anchor)
    onSeekRef.current(pending.anchor)
  })

  function renderCard(card: BodyCardGroup, cardIndex: number) {
    const inCard = groups.flatMap((group, groupIndex) => (group.cardIndex === cardIndex ? [{ group, groupIndex }] : []))
    const header = inCard.length === 1 ? inCard[0] : undefined
    return (
      <BodyCard
        key={card.key}
        name={card.name}
        styleName={card.styleName}
        kind={card.kind}
        tone={card.tone}
        keep={virtualized ? undefined : keeps[cardIndex]}
        arriving={arriving.has(card.rows[0]?.index ?? -1)}
        updated={Math.max(0, ...card.rows.map((row) => updated[row.index] ?? 0))}
        sortableId={header && !locked ? `g${header.groupIndex}` : undefined}
        staticId={card.key}
      >
        {card.rows.map((row) => {
          /** 同一张卡里的每一行都指向同一个内容块，工具条上的移动和转换作用在整块上，不随行变化。 */
          const mover = header ?? inCard.find((item) => item.group.start === row.index)
          return (
            <BlockView
              key={`${row.index}-${row.slot || row.block.type}`}
              line={line}
              articleId={articleId}
              opening={row.index === lead}
              row={row}
              marks={marks}
              hits={hits}
              issueTexts={issueTexts}
              locked={locked}
              write={write}
              onChange={replaceBlock}
              onSeek={onSeek}
              onZoom={onZoom}
              onCommit={onCommit}
              onJump={onJump}
              savedAnchor={savedAnchor}
              movable={Boolean(mover && !locked)}
              moveGroupIndex={mover?.groupIndex}
              canMoveUp={Boolean(mover && mover.groupIndex > 0)}
              canMoveDown={Boolean(mover && mover.groupIndex < groups.length - 1)}
              onMove={moveGroup}
              onInsert={insertAfter}
              onRemove={removeAt}
              onConvert={convertAt}
              onSetOrdered={setStepsOrdered}
              imageSizes={imageSizes}
              generated={generated}
              onGenerated={onGenerated}
            />
          )
        })}
      </BodyCard>
    )
  }

  return (
    <DndContext
      sensors={locked ? [] : sensors}
      collisionDetection={closestCenter}
      onDragStart={() => setDragging(true)}
      onDragEnd={(event) => {
        setDragging(false)
        handleDragEnd(event)
      }}
      onDragCancel={() => setDragging(false)}
    >
      <SortableContext items={sortableIds} strategy={verticalListSortingStrategy}>
        {cards.length > 0 ? <p className="body-prose-rule">{copy.blockUi.body}</p> : null}
        {virtualized ? (
          <div ref={listRef} className="body-card-list" style={{ height: virtualizer.getTotalSize() }}>
            {virtualizer.getVirtualItems().map((item) => {
              const card = cards[item.index]
              if (!card) return null
              return (
                <div
                  key={item.key}
                  data-index={item.index}
                  data-keep={keeps[item.index]}
                  ref={virtualizer.measureElement}
                  className="body-card-slot"
                  style={{
                    position: 'absolute',
                    left: 0,
                    width: '100%',
                    top: item.start - scrollMargin,
                    paddingTop: item.index > 0 ? (EXTRA_TOP[card.kind] ?? 0) : 0,
                  }}
                >
                  {renderCard(card, item.index)}
                </div>
              )
            })}
          </div>
        ) : (
          cards.map((card, cardIndex) => renderCard(card, cardIndex))
        )}
      </SortableContext>
      {!locked && blocks.length === 0 ? (
        <div className="body-block">
          <span className="body-tools is-static">
            <StructureTools onInsert={(type) => insertAfter(-1, type)} />
          </span>
        </div>
      ) : null}
    </DndContext>
  )
})

function removeHintFor(block: Block, slot: string, copy: StudioCopy): string | undefined {
  if (!clearOnlySlotHint(block, slot)) return undefined
  if (block.type === 'term') return copy.blockUi.removeTerm
  if (block.type === 'paragraph') return copy.blockUi.removeCost
  return clearOnlySlotHint(block, slot)
}

function FieldLock({ reason }: { reason: string }) {
  return (
    <Tip
      trigger={
        <button type="button" className="body-card-lock" aria-label={reason}>
          <DESK_MARK.lock className="size-3" aria-hidden />
        </button>
      }
    >
      {reason}
    </Tip>
  )
}

function attachCardChrome(children: ReactNode, cardChrome: ReactNode, cardMoves: ReactNode, chromeKey: string) {
  const kids = Children.toArray(children)
  const hostIndex = kids.findIndex((child) => isValidElement(child) && typeof child.type !== 'string')
  if (hostIndex < 0) return { hostIndex, children: kids }
  return {
    hostIndex,
    children: kids.map((child, index) => {
      if (index !== hostIndex || !isValidElement(child)) return child
      return cloneElement(
        child as ReactElement<{
          cardChrome?: ReactNode
          cardMoves?: ReactNode
          chromeKey?: string
        }>,
        {
          cardChrome,
          cardMoves,
          chromeKey,
        },
      )
    }),
  }
}

export function BodyCard({
  name,
  styleName,
  kind,
  tone,
  lockReason,
  sortableId,
  staticId,
  keep,
  arriving,
  updated = 0,
  count,
  countOver,
  children,
}: {
  name: string
  styleName?: string | null
  kind?: string
  tone: 'head' | 'paragraph' | 'yellow' | 'figure' | 'gray'
  lockReason?: string
  sortableId?: string
  staticId?: string
  /** 块对象的稳定身份。下标变了之后，滚动锚点仍能找到这一张卡。 */
  keep?: string
  /** 流式写回刚追加的卡片，首次落位时淡入上移。 */
  arriving?: boolean
  /** 流式写回改写已有字段时递增的令牌，重放一次更新提示。 */
  updated?: number
  /** 跟在卡片类型名下面的计数或规格提示（可含换行），例如 185 / 1000、4:3\n1600×1200。 */
  count?: string
  /** 计数超出上限时标红加粗。 */
  countOver?: boolean
  children: ReactNode
}) {
  const copy = useCopy()
  const { locale } = useLocale()
  const shownName = name ? displayKind(name, locale) : ''
  const shownStyle = styleName ? displayKind(styleName, locale) : ''
  const sortable = useSortable({
    id: sortableId ?? `card:${staticId ?? name}`,
    disabled: !sortableId,
    animateLayoutChanges: () => false,
  })
  const sortableActive = Boolean(sortableId)
  const transform = sortable.transform ? `translate3d(${sortable.transform.x}px, ${sortable.transform.y}px, 0)` : undefined
  const listenersRef = useRef(sortable.listeners)
  listenersRef.current = sortable.listeners
  const chromeKey = [
    locale,
    shownName,
    shownStyle,
    sortableActive ? (sortableId ?? '') : '',
    lockReason ?? '',
    count ?? '',
    countOver ? 'over' : '',
  ].join('|')
  const nameRow = name ? (
    <div className="body-card-name">
      {sortableActive ? (
        <span className="body-tools">
          <button
            type="button"
            className="body-drag"
            aria-label={copy.blockUi.drag}
            title={copy.blockUi.drag}
            {...sortable.attributes}
            onPointerDown={(event) => listenersRef.current?.onPointerDown?.(event)}
          >
            <DESK_MARK.grip className="size-3" aria-hidden />
          </button>
        </span>
      ) : null}
      <span className="body-card-name-line">
        <span>{shownName}</span>
        {lockReason ? <FieldLock reason={lockReason} /> : null}
      </span>
      {shownStyle ? <span className="body-card-style">{shownStyle}</span> : null}
      {count != null ? <span className={`body-stats muted${countOver ? ' ship-count-over' : ''}`}>{count}</span> : null}
    </div>
  ) : null
  const hosted = attachCardChrome(children, nameRow, null, chromeKey)
  return (
    <div
      ref={sortableActive ? sortable.setNodeRef : undefined}
      style={sortableActive ? { transform, transition: sortable.transition } : undefined}
      data-kind={kind}
      data-keep={keep || undefined}
      className={`body-card body-card-${tone}${sortable.isDragging ? ' is-dragging' : ''}${arriving ? ' is-arriving' : ''}`}
    >
      {updated > 0 ? <span key={updated} className="body-card-updated" aria-hidden /> : null}
      {hosted.hostIndex < 0 && nameRow ? <div className="body-card-toolbar">{nameRow}</div> : null}
      {hosted.children}
    </div>
  )
}

const TOOL_BUTTON_CLASS = 'h-6 min-h-6 w-6 rounded-sm px-0'

function ToolIconButton({
  label,
  tip = label,
  className,
  variant = 'bare',
  disabled,
  onClick,
  children,
}: {
  label: string
  tip?: string
  className: string
  variant?: 'bare' | 'bareDanger'
  disabled?: boolean
  onClick: () => void
  children: ReactNode
}) {
  const button = (
    <Button
      variant={variant}
      size="sm"
      className={`${className} ${TOOL_BUTTON_CLASS}`}
      disabled={disabled}
      aria-label={label}
      onClick={onClick}
    >
      {children}
    </Button>
  )
  // 停用的按钮收不到悬停，套一层外层承接气泡。
  return <Tip trigger={disabled ? <span className="inline-flex">{button}</span> : button}>{tip}</Tip>
}

function ToolMenuButton({
  label,
  menuLabel = label,
  className,
  icon,
  popupClassName,
  children,
}: {
  label: string
  menuLabel?: string
  className: string
  icon: ReactNode
  popupClassName: string
  children: ReactNode
}) {
  return (
    <MenuShell
      trigger={
        <Tip
          trigger={
            <Menu.Trigger
              render={<Button variant="bare" size="sm" className={`${className} ${TOOL_BUTTON_CLASS}`} aria-label={label} />}
            >
              {icon}
            </Menu.Trigger>
          }
        >
          {label}
        </Tip>
      }
      label={menuLabel}
      popupClassName={popupClassName}
      sideOffset={10}
    >
      {children}
    </MenuShell>
  )
}

function StructureTools({
  disabled,
  locked,
  move,
  onMove,
  onInsert,
  onRemove,
  removeHint,
  convert,
  theme,
  listStyle,
}: {
  disabled?: boolean
  locked?: boolean
  move?: { up: boolean; down: boolean }
  onMove?: (direction: -1 | 1) => void
  onInsert?: (type: InsertableType) => void
  onRemove?: () => void
  removeHint?: string
  convert?: { current: string; onConvert: (type: InsertableType) => void }
  theme?: { current: BrickName | null; onYellow: () => void }
  listStyle?: { ordered: boolean; onOrdered: (ordered: boolean) => void }
}) {
  const copy = useCopy()
  const { locale } = useLocale()
  if (locked || disabled || !onInsert) return null
  const insert = onInsert
  const ui = copy.blockUi

  return (
    <>
      <ToolMenuButton
        label={ui.insert}
        menuLabel={ui.insertShort}
        className="body-insert"
        popupClassName="body-module-menu"
        icon={<TOOL_MARK.insert className="size-3.5" />}
      >
        {BODY_INSERT_OPTIONS.map((row) => (
          <ModuleMenuItem key={row.type} type={row.type} label={displayKind(row.label, locale)} onPick={insert} />
        ))}
      </ToolMenuButton>
      {move && onMove ? (
        <>
          <MoveButton direction={-1} enabled={move.up} onMove={onMove} />
          <MoveButton direction={1} enabled={move.down} onMove={onMove} />
        </>
      ) : null}
      {listStyle ? (
        <ToolMenuButton
          label={ui.listStyle}
          className="body-list-style"
          popupClassName="body-list-style-menu"
          icon={<TOOL_MARK.listStyle className="size-3.5" />}
        >
          {(
            [
              { ordered: true, label: ui.ordered },
              { ordered: false, label: ui.unordered },
            ] as const
          ).map((row) => {
            const selected = listStyle.ordered === row.ordered
            return (
              <MenuChoiceItem
                key={String(row.ordered)}
                selected={selected}
                onClick={() => listStyle.onOrdered(row.ordered)}
              >
                <span>{row.label}</span>
              </MenuChoiceItem>
            )
          })}
        </ToolMenuButton>
      ) : null}
      {convert ? (
        <ToolMenuButton
          label={ui.convert}
          className="body-convert"
          popupClassName="body-module-menu"
          icon={<TOOL_MARK.convert className="size-3.5" />}
        >
          {BODY_CONVERT_OPTIONS.map((row) => (
            <ModuleMenuItem
              key={row.type}
              type={row.type}
              label={displayKind(row.label, locale)}
              selected={row.type === convert.current}
              onPick={convert.onConvert}
            />
          ))}
        </ToolMenuButton>
      ) : null}
      {theme ? (
        <ToolMenuButton
          label={ui.theme}
          className="body-theme"
          popupClassName="body-theme-menu"
          icon={<TOOL_MARK.theme className="size-3.5" />}
        >
          {(
            [
              { name: BRICK_LABEL.black, label: ui.brickBlack },
              { name: BRICK_LABEL.yellow, label: ui.brickYellow },
              { name: BRICK_LABEL.gray, label: ui.brickGray },
            ] as const
          ).map((row) => {
            const selected = theme.current === row.name
            const enabled = row.name === BRICK_LABEL.yellow
            return (
              <MenuChoiceItem
                key={row.name}
                selected={selected}
                disabled={!enabled}
                onClick={() => {
                  if (enabled) theme.onYellow()
                }}
              >
                <span>{row.label}</span>
              </MenuChoiceItem>
            )
          })}
        </ToolMenuButton>
      ) : null}
      {onRemove ? (
        <ToolIconButton
          label={copy.delete}
          tip={removeHint ?? copy.delete}
          className="body-remove"
          variant="bareDanger"
          disabled={removeHint != null}
          onClick={onRemove}
        >
          <TOOL_MARK.remove className="size-3.5" />
        </ToolIconButton>
      ) : null}
    </>
  )
}

function MoveButton({
  direction,
  enabled,
  onMove,
}: {
  direction: -1 | 1
  enabled: boolean
  onMove: (direction: -1 | 1) => void
}) {
  const copy = useCopy()
  const label = direction < 0 ? copy.blockUi.moveUp : copy.blockUi.moveDown
  return (
    <ToolIconButton label={label} className="body-move" disabled={!enabled} onClick={() => onMove(direction)}>
      {direction < 0 ? <TOOL_MARK.moveUp className="size-3.5" /> : <TOOL_MARK.moveDown className="size-3.5" />}
    </ToolIconButton>
  )
}

function markAt(marks: FieldMark[], anchor: string): FieldMark {
  return marks.find((item) => item.anchor === anchor) ?? { anchor }
}

function GrowText({
  value,
  locked,
  busy,
  anchor,
  saved,
  placeholder,
  label,
  autoFocus,
  onChange,
  onSeek,
  onCommit,
  onLeave,
  generated,
}: {
  value: string
  locked: boolean
  busy: boolean
  anchor: string
  saved: boolean
  placeholder?: string
  label: string
  autoFocus?: boolean
  generated?: readonly string[]
  onChange: (value: string) => void
  onSeek: (anchor: string) => void
  onCommit: (anchor: string) => void
  onLeave?: () => void
}) {
  const { locale } = useLocale()
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  useEffect(() => {
    if (autoFocus) fieldRef.current?.focus()
  }, [autoFocus])
  return (
    <MarkedField
      ref={fieldRef}
      generated={generated}
      className={`ship-input body-grow${saved ? ' body-just-saved' : ''}`}
      rows={1}
      value={value}
      aria-label={displayKind(label, locale)}
      placeholder={placeholder ? displayKind(placeholder, locale) : undefined}
      disabled={locked || busy}
      data-edit={anchor}
      onFocus={() => onSeek(anchor)}
      onChange={(e) => onChange(e.target.value)}
      onBlur={(e: FocusEvent<HTMLTextAreaElement>) => {
        if (isOverlayBlur(e)) return
        onCommit(anchor)
        onLeave?.()
      }}
    />
  )
}

type TextCellProps = {
  rowIndex: number
  slot: string
  movable: boolean
  moveGroupIndex?: number
  canMoveUp: boolean
  canMoveDown: boolean
  convert?: { current: string }
  theme?: { current: BrickName | null; onYellow: () => void }
  listStyle?: { ordered: boolean; onOrdered: (ordered: boolean) => void }
  removeHint?: string
  noTools?: boolean
  cardChrome?: ReactNode
  cardMoves?: ReactNode
  chromeKey?: string
  fieldLabel?: string
  /** 写稿用的栏位名。不写时跟可见字段名相同。 */
  prompt?: string
  prefix?: ReactNode
  /** 前缀输入框（章节序号）的值和保存闪烁。前缀节点每次渲染都会新建，memo 靠这两个标量决定要不要重画。 */
  prefixValue?: string
  prefixSaved?: boolean
  value: string
  locked: boolean
  anchor: string
  saved: boolean
  placeholder?: string
  layout?: string
  field: string
  preferenceKey: string
  write?: { stage: string }
  articleId: string
  neighbors: { before?: string; after?: string }
  issueText?: string
  onChange: (value: string) => void
  onSeek: (anchor: string) => void
  onCommit: (anchor: string) => void
  onMove: (groupIndex: number, direction: -1 | 1) => void
  onInsert: (index: number, type: InsertableType, slot?: string) => void
  onRemove: (index: number, slot: string) => void
  onConvert: (index: number, type: InsertableType) => void
  onJump?: (anchor: string) => void
  generated?: readonly string[]
  onGenerated?: (text: string) => void
}

function TextCellBase({
  rowIndex,
  slot,
  movable,
  moveGroupIndex,
  canMoveUp,
  canMoveDown,
  convert,
  theme,
  listStyle,
  removeHint,
  noTools,
  cardChrome,
  cardMoves,
  fieldLabel,
  prompt,
  prefix,
  value,
  locked,
  anchor,
  saved,
  placeholder,
  field,
  preferenceKey,
  write,
  articleId,
  neighbors,
  issueText,
  onChange,
  onSeek,
  onCommit,
  onMove,
  onInsert,
  onRemove,
  onConvert,
  onJump,
  generated,
  onGenerated,
}: TextCellProps) {
  const { locale } = useLocale()
  const [llmBusy, setLlmBusy] = useState(false)
  return (
    <FieldCard
      fieldLabel={fieldLabel}
      issue={issueText}
      onIssueJump={onJump ? () => onJump(anchor) : undefined}
      cardChrome={cardChrome}
      cardMoves={cardMoves}
      prefix={prefix}
      tools={
        !write && noTools ? undefined : (
          <>
            {write ? (
              <LlmFieldWrite
                articleId={articleId}
                stage={write.stage}
                field={prompt ?? field}
                preferenceKey={preferenceKey}
                value={value}
                neighbors={neighbors}
                disabled={locked}
                onAccept={(text) => {
                  onChange(text)
                  onGenerated?.(text)
                  onCommit(anchor)
                }}
                onBusy={setLlmBusy}
              />
            ) : null}
            {noTools ? null : (
              <StructureTools
                locked={locked}
                move={movable ? { up: canMoveUp, down: canMoveDown } : undefined}
                onMove={movable && moveGroupIndex != null ? (direction) => onMove(moveGroupIndex, direction) : undefined}
                onInsert={(type) => onInsert(rowIndex, type, slot)}
                onRemove={() => onRemove(rowIndex, slot)}
                removeHint={removeHint}
                convert={
                  convert
                    ? {
                        current: convert.current,
                        onConvert: (type) => onConvert(rowIndex, type),
                      }
                    : undefined
                }
                theme={theme}
                listStyle={listStyle}
              />
            )}
          </>
        )
      }
    >
      <GrowText
        value={value}
        locked={locked}
        busy={llmBusy}
        anchor={anchor}
        saved={saved}
        placeholder={placeholder ? displayKind(placeholder, locale) : undefined}
        label={displayKind(field, locale)}
        generated={generated}
        onChange={onChange}
        onSeek={onSeek}
        onCommit={onCommit}
      />
    </FieldCard>
  )
}

/**
 * 打字时只重渲染正在编辑的格：回调与工具/前缀节点的行为只依赖上面逐一比较过的属性
 * （blocks/locked/位置/转换开关），这些变化必然伴随块对象或比较项变化，所以比较器略过它们的引用相等。
 */
const TextCell = memo(TextCellBase, (prev, next) => {
  return (
    prev.value === next.value &&
    prev.rowIndex === next.rowIndex &&
    prev.slot === next.slot &&
    prev.movable === next.movable &&
    prev.moveGroupIndex === next.moveGroupIndex &&
    prev.canMoveUp === next.canMoveUp &&
    prev.canMoveDown === next.canMoveDown &&
    prev.convert?.current === next.convert?.current &&
    Boolean(prev.theme) === Boolean(next.theme) &&
    prev.theme?.current === next.theme?.current &&
    prev.listStyle?.ordered === next.listStyle?.ordered &&
    prev.removeHint === next.removeHint &&
    prev.noTools === next.noTools &&
    prev.chromeKey === next.chromeKey &&
    prev.locked === next.locked &&
    prev.anchor === next.anchor &&
    prev.saved === next.saved &&
    prev.placeholder === next.placeholder &&
    prev.prefixValue === next.prefixValue &&
    prev.prefixSaved === next.prefixSaved &&
    prev.fieldLabel === next.fieldLabel &&
    prev.prompt === next.prompt &&
    prev.layout === next.layout &&
    prev.field === next.field &&
    prev.preferenceKey === next.preferenceKey &&
    prev.write === next.write &&
    prev.articleId === next.articleId &&
    prev.neighbors?.before === next.neighbors?.before &&
    prev.neighbors?.after === next.neighbors?.after &&
    prev.issueText === next.issueText &&
    prev.generated === next.generated &&
    prev.onGenerated === next.onGenerated
  )
})

type FigureSlotProps = {
  line: string
  articleId: string
  figure: FigureRecord
  shown: boolean
  rowIndex: number
  slot: string
  movable: boolean
  moveGroupIndex?: number
  canMoveUp: boolean
  canMoveDown: boolean
  cardChrome?: ReactNode
  cardMoves?: ReactNode
  chromeKey?: string
  anchor: string
  savedAnchor: string
  locked: boolean
  width?: number
  height?: number
  onSeek: (anchor: string) => void
  onZoom: (src: string) => void
  onFigure: (next: FigureRecord) => void
  onCommit: (anchor: string) => void
  onMove: (groupIndex: number, direction: -1 | 1) => void
  onInsert: (index: number, type: InsertableType, slot?: string) => void
  onRemove: (index: number, slot: string) => void
  generated?: readonly string[]
}

function FigureCaption({
  value,
  anchor,
  saved,
  locked,
  onChange,
  onSeek,
  onCommit,
  generated,
}: {
  value: string
  anchor: string
  saved: boolean
  locked: boolean
  generated?: readonly string[]
  onChange: (text: string) => void
  onSeek: (anchor: string) => void
  onCommit: (anchor: string) => void
}) {
  const copy = useCopy()
  const label = copy.blockUi.caption
  const [editing, setEditing] = useState(false)
  const empty = value.trim() === ''
  return (
    <div className="body-figure-caption">
      <p className="body-col">{label}</p>
      {empty && !editing ? (
        <button type="button" className="field-add" data-edit={anchor} onClick={() => setEditing(true)}>
          {copy.blockUi.addField}
        </button>
      ) : (
        <GrowText
          value={value}
          locked={locked}
          busy={false}
          anchor={anchor}
          saved={saved}
          placeholder={copy.blockUi.captionPlaceholder}
          label={label}
          autoFocus={editing}
          generated={generated}
          onChange={onChange}
          onSeek={onSeek}
          onCommit={onCommit}
          onLeave={() => {
            if (value.trim() === '') setEditing(false)
          }}
        />
      )}
    </div>
  )
}

function FigureSlotBase({
  line,
  articleId,
  figure,
  shown,
  rowIndex,
  slot,
  movable,
  moveGroupIndex,
  canMoveUp,
  canMoveDown,
  cardChrome,
  cardMoves,
  anchor,
  savedAnchor,
  locked,
  width,
  height,
  onSeek,
  onZoom,
  onFigure,
  onCommit,
  onMove,
  onInsert,
  onRemove,
  generated,
}: FigureSlotProps) {
  const copy = useCopy()
  const scriptAnchor = `${anchor}.script`
  const captionAnchor = `${anchor}.caption`
  const src = `/wechat-article-images/${encodeURIComponent(articleId)}/${encodeURIComponent(figure.file)}`
  return (
    <FieldCard
      cardChrome={cardChrome}
      cardMoves={cardMoves}
      tools={
        <StructureTools
          locked={locked}
          move={movable ? { up: canMoveUp, down: canMoveDown } : undefined}
          onMove={movable && moveGroupIndex != null ? (direction) => onMove(moveGroupIndex, direction) : undefined}
          onInsert={(type) => onInsert(rowIndex, type, slot)}
          onRemove={() => onRemove(rowIndex, slot)}
        />
      }
    >
      <div className={`body-figure${savedAnchor === anchor ? ' body-just-saved' : ''}`}>
        <ImageField
          line={line}
          id={articleId}
          value={shown ? figure.file : ''}
          src={src}
          accept={IMAGE_ACCEPT}
          label={copy.blockUi.figureArea}
          pickLabel={copy.imageEdit.pick}
          fit="contain"
          dataEdit={anchor}
          width={shown ? width : undefined}
          height={shown ? height : undefined}
          pickClassName="body-figure-frame"
          busy={locked}
          onZoom={onZoom}
          onImageSeek={() => onSeek(anchor)}
          onCopy={() => copyArticleFigure(articleId, figure.file)}
          onUploaded={(file) => onFigure({ ...figure, file })}
          onRemove={() => onFigure({ ...figure, file: '' })}
          removeLabel={copy.imageEdit.removeImage}
        />
        <FigureCaption
          value={figure.caption}
          anchor={captionAnchor}
          saved={savedAnchor === captionAnchor}
          locked={locked}
          onChange={(caption) => onFigure({ ...figure, caption })}
          onSeek={onSeek}
          onCommit={onCommit}
          generated={generated}
        />
        <ImageNoteField
          className="body-figure-note"
          value={figure.script}
          anchor={scriptAnchor}
          saved={savedAnchor === scriptAnchor}
          locked={locked}
          onChange={(script) => onFigure({ ...figure, script })}
          onSeek={onSeek}
          onCommit={() => onCommit(scriptAnchor)}
          generated={generated}
        />
      </div>
    </FieldCard>
  )
}

const FigureSlot = memo(FigureSlotBase, (prev, next) => {
  return (
    prev.articleId === next.articleId &&
    prev.figure.file === next.figure.file &&
    prev.figure.script === next.figure.script &&
    prev.figure.caption === next.figure.caption &&
    prev.shown === next.shown &&
    prev.line === next.line &&
    prev.rowIndex === next.rowIndex &&
    prev.slot === next.slot &&
    prev.movable === next.movable &&
    prev.moveGroupIndex === next.moveGroupIndex &&
    prev.canMoveUp === next.canMoveUp &&
    prev.canMoveDown === next.canMoveDown &&
    prev.chromeKey === next.chromeKey &&
    prev.anchor === next.anchor &&
    prev.savedAnchor === next.savedAnchor &&
    prev.locked === next.locked &&
    prev.width === next.width &&
    prev.height === next.height &&
    prev.generated === next.generated
  )
})

function cardTone(block: Block): 'head' | 'paragraph' | 'yellow' | 'figure' | 'gray' {
  if (block.type === 'paragraph' && block.theme === '黄砖') return 'yellow'
  if (block.type === 'term') return 'gray'
  if (block.type === 'figure') return 'figure'
  if (block.type === 'paragraph' || block.type === 'divider') return 'paragraph'
  return 'head'
}

function bodyRows(blocks: Block[]): BodyRow[] {
  const rows: BodyRow[] = []
  blocks.forEach((block, index) => {
    const slots = bodySlots(block)
    slots.forEach((slot, slotAt) => {
      rows.push({ block, index, slot, slotAt, slotCount: slots.length })
    })
  })
  return rows
}

function rowAnchor(row: BodyRow): string {
  const at = String(row.index)
  switch (row.block.type) {
    case 'term':
      return row.slot ? `${at}.${row.slot}` : `${at}.name`
    case 'paragraph':
      return row.slot === 'cost' ? `${at}.cost` : at
    case 'compare':
      return `${at}.${row.slot}l`
    case 'steps':
      return `${at}.${row.slot}`
    default:
      return at
  }
}

function startsCard(_mark: FieldMark, row: BodyRow, prev?: BodyRow): boolean {
  if (!prev) return true
  return row.index !== prev.index
}

/** 每一块自成一组，移动只动这一块。 */
function moveGroups(cards: BodyCardGroup[]): { start: number; end: number; cardIndex: number }[] {
  const firstCard = new Map<number, number>()
  cards.forEach((card, cardIndex) => {
    for (const row of card.rows) {
      if (!firstCard.has(row.index)) firstCard.set(row.index, cardIndex)
    }
  })
  return [...firstCard.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([index, cardIndex]) => ({ start: index, end: index, cardIndex }))
}

function groupCards(rows: BodyRow[], marks: FieldMark[]): BodyCardGroup[] {
  const cards: BodyCardGroup[] = []
  rows.forEach((row) => {
    const mark = markAt(marks, rowAnchor(row))
    const prev = cards.at(-1)?.rows.at(-1)
    if (!prev || startsCard(mark, row, prev)) {
      cards.push({
        key: `${row.index}-${row.slot || row.block.type}`,
        name: LAYOUT_LABEL[row.block.type],
        styleName: brickOf(row.block),
        kind: row.block.type,
        tone: cardTone(row.block),
        rows: [row],
      })
      return
    }
    cards.at(-1)!.rows.push(row)
  })
  return cards
}

function BlockView({
  line,
  articleId,
  opening,
  row,
  marks,
  hits,
  issueTexts,
  locked,
  write,
  onChange,
  onSeek,
  onZoom,
  onCommit,
  onJump,
  savedAnchor,
  movable,
  moveGroupIndex,
  canMoveUp,
  canMoveDown,
  cardChrome,
  cardMoves,
  chromeKey,
  onMove,
  onInsert,
  onRemove,
  onConvert,
  onSetOrdered,
  imageSizes,
  generated,
  onGenerated,
}: {
  line: string
  articleId: string
  opening: boolean
  row: BodyRow
  marks: FieldMark[]
  hits: ReturnType<typeof fieldHits>
  issueTexts: Map<string, string>
  locked: boolean
  write?: { stage: string }
  onChange: (index: number, block: Block) => void
  onSeek: (anchor: string) => void
  onZoom: (src: string) => void
  onCommit: (anchor: string) => void
  onJump?: (anchor: string) => void
  savedAnchor: string
  movable: boolean
  moveGroupIndex?: number
  canMoveUp: boolean
  canMoveDown: boolean
  cardChrome?: ReactNode
  cardMoves?: ReactNode
  chromeKey?: string
  onMove: (groupIndex: number, direction: -1 | 1) => void
  onInsert: (index: number, type: InsertableType, slot?: string) => void
  onRemove: (index: number, slot: string) => void
  onConvert: (index: number, type: InsertableType) => void
  onSetOrdered: (index: number, ordered: boolean) => void
  imageSizes?: Readonly<Record<string, ImagePixelSize>>
  generated?: readonly string[]
  onGenerated?: (text: string) => void
}) {
  const copy = useCopy()
  const { block, index, slot, slotAt } = row
  const at = String(index)
  /** 「更换」作用在整块，同一张卡的每一行都提供，菜单项不随指向哪一行变化。 */
  const convert = !locked && convertibleText(block) != null ? { current: block.type } : undefined
  /** 版式是段落独有的能力，不把空开关传给其他块。 */
  const theme =
    block.type === 'paragraph'
      ? {
          current: brickOf(block),
          onYellow: () => {
            const next = toggleYellowBrick(block)
            if (next) onChange(index, next)
          },
        }
      : undefined
  function issueAt(anchor: string): string | undefined {
    return issueTexts.get(anchor)
  }
  function cell(
    mark: FieldMark,
    value: string,
    anchor: string,
    onValue: (text: string) => void,
    placeholder?: string,
    extra?: {
      prefix?: ReactNode
      prefixValue?: string
      prefixSaved?: boolean
      noTools?: boolean
      fieldLabel?: string
      listStyle?: { ordered: boolean; onOrdered: (ordered: boolean) => void }
    },
  ) {
    const visible = hits.find((hit) => hit.anchor === anchor)?.kind ?? '段落'
    const asked = promptFieldName(block, anchor, opening) ?? visible
    return (
      <TextCell
        articleId={articleId}
        write={write}
        rowIndex={index}
        slot={slot}
        movable={movable}
        moveGroupIndex={moveGroupIndex}
        canMoveUp={canMoveUp}
        canMoveDown={canMoveDown}
        cardChrome={cardChrome}
        cardMoves={cardMoves}
        chromeKey={chromeKey}
        convert={convert}
        theme={extra?.noTools ? undefined : theme}
        listStyle={extra?.noTools ? undefined : extra?.listStyle}
        noTools={extra?.noTools}
        field={writeFieldName(visible)}
        prompt={asked}
        preferenceKey={writeFieldPreferenceKey(asked)}
        value={value}
        locked={locked}
        anchor={anchor}
        saved={savedAnchor === anchor}
        placeholder={placeholder ?? mark.placeholder}
        fieldLabel={extra?.fieldLabel}
        layout={mark.layout}
        prefix={extra?.prefix}
        prefixValue={extra?.prefixValue}
        prefixSaved={extra?.prefixSaved}
        issueText={issueAt(anchor)}
        generated={generated}
        onGenerated={onGenerated}
        removeHint={removeHintFor(block, slot, copy)}
        neighbors={neighborHits(hits, anchor)}
        onChange={onValue}
        onSeek={onSeek}
        onCommit={onCommit}
        onMove={onMove}
        onInsert={onInsert}
        onRemove={onRemove}
        onConvert={onConvert}
        onJump={onJump}
      />
    )
  }
  switch (block.type) {
    case 'section': {
      const mark = markAt(marks, at)
      const noAnchor = `${at}.no`
      return cell(mark, block.title, at, (title) => onChange(index, { ...block, title }), mark.placeholder, {
        prefix: (
          <input
            className={`body-index-input${savedAnchor === noAnchor ? ' body-just-saved' : ''}`}
            aria-label={copy.blockUi.index}
            title={copy.blockUi.index}
            placeholder="#"
            size={1}
            value={block.no}
            disabled={locked}
            data-edit={noAnchor}
            onFocus={() => onSeek(noAnchor)}
            onChange={(e) => onChange(index, { ...block, no: e.target.value })}
            onBlur={(e) => {
              if (isOverlayBlur(e)) return
              onCommit(noAnchor)
            }}
          />
        ),
        prefixValue: block.no,
        prefixSaved: savedAnchor === noAnchor,
      })
    }
    case 'term': {
      const nameSlot = slot === 'name'
      const mark = markAt(marks, nameSlot ? `${at}.name` : `${at}.text`)
      return cell(
        mark,
        nameSlot ? block.name : block.text,
        nameSlot ? `${at}.name` : `${at}.text`,
        (next) => onChange(index, nameSlot ? { ...block, name: next } : { ...block, text: next }),
        mark.placeholder,
      )
    }
    case 'heading':
    case 'quote':
    case 'code': {
      const mark = markAt(marks, at)
      return cell(mark, block.text, at, (text) => onChange(index, { ...block, text }), mark.placeholder)
    }
    case 'paragraph': {
      if (slot === 'cost') {
        const mark = markAt(marks, `${at}.cost`)
        return cell(mark, block.cost ?? '', `${at}.cost`, (cost) => onChange(index, { ...block, cost }), mark.placeholder)
      }
      const mark = markAt(marks, at)
      return cell(mark, block.text, at, (text) => onChange(index, { ...block, text }), mark.placeholder)
    }
    case 'divider':
      return (
        <FieldCard
          cardChrome={cardChrome}
          cardMoves={cardMoves}
          tools={
            <StructureTools
              locked={locked}
              move={movable ? { up: canMoveUp, down: canMoveDown } : undefined}
              onMove={movable && moveGroupIndex != null ? (direction) => onMove(moveGroupIndex, direction) : undefined}
              onInsert={(type) => onInsert(index, type, slot)}
              onRemove={() => onRemove(index, slot)}
            />
          }
        >
          <hr className="body-divider" />
        </FieldCard>
      )
    case 'compare': {
      const i = slotAt
      const pair = block.rows[i] ?? { left: '', right: '' }
      const left = markAt(marks, `${at}.r${i}l`)
      const right = markAt(marks, `${at}.r${i}r`)
      const rightKind = hits.find((hit) => hit.anchor === `${at}.r${i}r`)?.kind ?? '段落'
      const lastRow = i === block.rows.length - 1
      const addRow = () => {
        if (locked) return
        const rows = [...block.rows, { left: '', right: '' }]
        const anchor = `${at}.r${rows.length - 1}l`
        onChange(index, { ...block, rows })
        onSeek(anchor)
        onCommit(anchor)
      }
      return (
        <>
          <div className="compare-pair">
            {cell(
              left,
              pair.left,
              `${at}.r${i}l`,
              (next) =>
                onChange(index, {
                  ...block,
                  rows: block.rows.map((item, j) => (j === i ? { ...item, left: next } : item)),
                }),
              left.placeholder,
              { noTools: true, fieldLabel: ROLE_LABEL.compareItem },
            )}
            <TextCell
              articleId={articleId}
              write={write}
              rowIndex={index}
              slot={slot}
              movable={movable}
              moveGroupIndex={moveGroupIndex}
              canMoveUp={canMoveUp}
              canMoveDown={canMoveDown}
              convert={convert}
              field={writeFieldName(rightKind)}
              preferenceKey={writeFieldPreferenceKey(rightKind)}
              value={pair.right}
              locked={locked}
              anchor={`${at}.r${i}r`}
              saved={savedAnchor === `${at}.r${i}r`}
              placeholder={right.placeholder}
              fieldLabel={ROLE_LABEL.compareNote}
              layout={right.layout}
              issueText={issueAt(`${at}.r${i}r`)}
              neighbors={neighborHits(hits, `${at}.r${i}r`)}
              onChange={(next) =>
                onChange(index, {
                  ...block,
                  rows: block.rows.map((item, j) => (j === i ? { ...item, right: next } : item)),
                })
              }
              onSeek={onSeek}
              onCommit={onCommit}
              onMove={onMove}
              onInsert={onInsert}
              onRemove={onRemove}
              onConvert={onConvert}
              onJump={onJump}
              generated={generated}
              onGenerated={onGenerated}
            />
          </div>
          {lastRow && !locked ? (
            <div className="body-card-foot">
              <Button variant="ghost" size="sm" onClick={addRow} title={copy.blockUi.addRow}>
                <TOOL_MARK.insert className="size-3.5" />
                {copy.blockUi.addRow}
              </Button>
            </div>
          ) : null}
        </>
      )
    }
    case 'steps': {
      const ordered = block.ordered !== false
      const i = slotAt
      const itemAnchor = `${at}.i${i}`
      const mark = markAt(marks, itemAnchor)
      const isLast = i === block.items.length - 1
      const addItem = () => {
        if (locked) return
        const items = [...block.items, '']
        const anchor = `${at}.i${items.length - 1}`
        onChange(index, { ...block, items })
        onSeek(anchor)
        onCommit(anchor)
      }
      const listStyle = locked ? undefined : { ordered, onOrdered: (next: boolean) => onSetOrdered(index, next) }
      return (
        <>
          {cell(
            mark,
            block.items[i] ?? '',
            itemAnchor,
            (text) =>
              onChange(index, {
                ...block,
                items: block.items.map((item, j) => (j === i ? text : item)),
              }),
            undefined,
            {
              prefix: <span className="body-index">{ordered ? String(i + 1) : '•'}</span>,
              listStyle,
            },
          )}
          {isLast && !locked ? (
            <div className="body-card-foot">
              <Button variant="ghost" size="sm" onClick={addItem} title={copy.blockUi.addItem}>
                <TOOL_MARK.insert className="size-3.5" />
                {copy.blockUi.addItem}
              </Button>
            </div>
          ) : null}
        </>
      )
    }
    case 'figure': {
      return (
        <FigureSlot
          line={line}
          articleId={articleId}
          figure={block}
          shown={hasFigureImage(block.file)}
          rowIndex={index}
          slot={slot}
          movable={movable}
          moveGroupIndex={moveGroupIndex}
          canMoveUp={canMoveUp}
          canMoveDown={canMoveDown}
          cardChrome={cardChrome}
          cardMoves={cardMoves}
          chromeKey={chromeKey}
          anchor={at}
          savedAnchor={savedAnchor}
          locked={locked}
          width={imageSizes?.[block.file]?.width}
          generated={generated}
          height={imageSizes?.[block.file]?.height}
          onSeek={onSeek}
          onZoom={onZoom}
          onFigure={(next) => onChange(index, { ...block, ...next })}
          onCommit={onCommit}
          onMove={onMove}
          onInsert={onInsert}
          onRemove={onRemove}
        />
      )
    }
  }
}
