import type { Block } from './blocks.ts'
import { BRICK_LABEL, LAYOUT_LABEL, fieldAnchor } from './preview.ts'

/** 插入和更换共用这一份顺序：最常用的段落第一，两级标题相邻且章节在前，
    其余按语义标记（名词、引用）、结构块（步骤、对照）、特殊块（代码）、分隔（分割线）和媒体（配图）收尾。 */
export const BODY_INSERT_OPTIONS = [
  { type: 'paragraph', label: LAYOUT_LABEL.paragraph },
  { type: 'section', label: LAYOUT_LABEL.section },
  { type: 'heading', label: LAYOUT_LABEL.heading },
  { type: 'term', label: LAYOUT_LABEL.term },
  { type: 'quote', label: LAYOUT_LABEL.quote },
  { type: 'steps', label: LAYOUT_LABEL.steps },
  { type: 'compare', label: LAYOUT_LABEL.compare },
  { type: 'code', label: LAYOUT_LABEL.code },
  { type: 'divider', label: LAYOUT_LABEL.divider },
  { type: 'figure', label: LAYOUT_LABEL.figure },
] as const

export type BrickName = '黑砖' | '黄砖' | '灰砖'

export type InsertableType = (typeof BODY_INSERT_OPTIONS)[number]['type']

/** 转换菜单列的是全部文字模块候选；配图和分割线不参与转换。 */
export const BODY_CONVERT_OPTIONS = BODY_INSERT_OPTIONS.filter((row) => row.type !== 'figure' && row.type !== 'divider')

export type BodyEdit = {
  blocks: Block[]
  focus: string
}

export function emptyBlock(type: InsertableType): Block {
  switch (type) {
    case 'section':
      return { type: 'section', no: '', title: '' }
    case 'paragraph':
      return { type: 'paragraph', text: '' }
    case 'heading':
      return { type: 'heading', text: '' }
    case 'term':
      return { type: 'term', name: '', text: '' }
    case 'steps':
      return { type: 'steps', items: [''] }
    case 'quote':
      return { type: 'quote', text: '' }
    case 'compare':
      return { type: 'compare', rows: [{ left: '', right: '' }] }
    case 'code':
      return { type: 'code', text: '' }
    case 'figure':
      return { type: 'figure', file: '', script: '', caption: '' }
    case 'divider':
      return { type: 'divider' }
  }
}

export function brickOf(block: Block): BrickName | null {
  if (block.type === 'section') return BRICK_LABEL.black
  if (block.type === 'term') return BRICK_LABEL.gray
  if (block.type === 'paragraph' && block.theme === '黄砖') return BRICK_LABEL.yellow
  return null
}

/** 段落可以加上或去掉黄砖。代价留在块上，去掉黄砖之后不印出。 */
export function toggleYellowBrick(block: Block): Block | null {
  if (block.type !== 'paragraph') return null
  if (block.theme === '黄砖') {
    const next: Extract<Block, { type: 'paragraph' }> = { type: 'paragraph', text: block.text }
    if (block.cost) next.cost = block.cost
    return next
  }
  const next: Extract<Block, { type: 'paragraph' }> = { type: 'paragraph', text: block.text, theme: '黄砖' }
  if (block.cost) next.cost = block.cost
  return next
}

export function removeBlockAt(blocks: Block[], index: number): Block[] {
  if (!blocks[index]) return blocks
  return blocks.filter((_, i) => i !== index)
}

export function insertBlockAfter(blocks: Block[], index: number, type: InsertableType): Block[] {
  const added = emptyBlock(type)
  if (blocks.length === 0) return [added]
  const at = Math.min(Math.max(index, -1), blocks.length - 1)
  return [...blocks.slice(0, at + 1), added, ...blocks.slice(at + 1)]
}

/** 把 [start, end] 搬到 targetIndex（原数组下标）处，splice 搬移语义；落点在自身区间内时原样返回。 */
export function moveBlockRangeTo(blocks: Block[], start: number, end: number, targetIndex: number): BodyEdit {
  const invalid =
    start < 0 ||
    end >= blocks.length ||
    start > end ||
    targetIndex < 0 ||
    targetIndex > blocks.length
  if (invalid) return { blocks, focus: blocks[start] ? fieldAnchor(blocks, start) : '' }
  if (targetIndex >= start && targetIndex <= end + 1) {
    return { blocks, focus: fieldAnchor(blocks, start) }
  }
  const moving = blocks.slice(start, end + 1)
  const rest = [...blocks.slice(0, start), ...blocks.slice(end + 1)]
  const at = targetIndex > end ? targetIndex - moving.length : targetIndex
  const next = [...rest.slice(0, at), ...moving, ...rest.slice(at)]
  return { blocks: next, focus: fieldAnchor(next, at) }
}

/** 更换模块时带走的文字。配图和分割线不参与。 */
export function convertibleText(block: Block): string | null {
  switch (block.type) {
    case 'paragraph':
    case 'heading':
    case 'quote':
    case 'code':
      return block.text
    case 'section':
      return block.title
    case 'term':
      return block.text || block.name
    case 'steps':
      return block.items.find((item) => item.trim() !== '') ?? ''
    case 'compare':
      return block.rows.map((row) => row.left || row.right).find((text) => text.trim() !== '') ?? ''
    default:
      return null
  }
}

/** 把一块转成目标类型，文字跟着走；不可转换或类型不变时返回 null（调用方原样保留）。 */
export function convertBlockType(block: Block, type: InsertableType): Block | null {
  const text = convertibleText(block)
  if (text == null || block.type === type) return null
  switch (type) {
    case 'paragraph':
    case 'heading':
    case 'quote':
    case 'code':
      return { type, text }
    case 'section':
      return { type: 'section', no: '', title: text }
    case 'term':
      return { type, name: '', text }
    case 'steps':
      return { type, items: [text] }
    case 'compare':
      return { type: 'compare', rows: [{ left: text, right: '' }] }
    case 'figure':
    case 'divider':
      return null
  }
}

export function bodySlots(block: Block): string[] {
  switch (block.type) {
    case 'paragraph':
      return block.theme === '黄砖' ? ['text', 'cost'] : ['']
    case 'term':
      return ['name', 'text']
    case 'steps':
      return block.items.map((_, i) => `i${i}`)
    case 'compare':
      return block.rows.map((_, i) => `r${i}`)
    default:
      return ['']
  }
}

export function removeBodySlot(blocks: Block[], index: number, slot: string): BodyEdit {
  const block = blocks[index]
  if (!block) return { blocks, focus: '' }
  if (slot === '') return dropBlock(blocks, index)

  if (block.type === 'steps') {
    const step = listIndex(slot, 'i', block.items.length)
    if (step == null) return keep(blocks, index)
    if (block.items.length <= 1) return dropBlock(blocks, index)
    const items = block.items.filter((_, i) => i !== step)
    const next = replaceAt(blocks, index, { ...block, items })
    return { blocks: next, focus: `${index}.i${Math.min(step, items.length - 1)}` }
  }

  if (block.type === 'compare') {
    const row = listIndex(slot, 'r', block.rows.length)
    if (row == null) return keep(blocks, index)
    if (block.rows.length <= 1) return dropBlock(blocks, index)
    const rows = block.rows.filter((_, i) => i !== row)
    const next = replaceAt(blocks, index, { type: 'compare', rows })
    return { blocks: next, focus: `${index}.r${Math.min(row, rows.length - 1)}l` }
  }

  if (block.type === 'paragraph' && block.theme === '黄砖') {
    if (slot === 'text') return dropBlock(blocks, index)
    if (slot === 'cost') return clearField(blocks, index, block.cost ?? '', { ...block, cost: '' }, `${index}.cost`)
  }
  if (block.type === 'term') {
    if (slot === 'name') return dropBlock(blocks, index)
    if (slot === 'text') return clearField(blocks, index, block.text, { ...block, text: '' }, `${index}.text`)
  }

  return dropBlock(blocks, index)
}

/**
 * 次格（释义、代价）的删除只清空文字、不删整块。这类格子的删除按钮置灰。
 * 分支与 removeBodySlot 里各 clearField 一一对应。
 */
export function clearOnlySlotHint(block: Block, slot: string): string | undefined {
  switch (block.type) {
    case 'term':
      return slot === 'text' ? '释义和名词在同一条里。删除名词才会整条去掉。' : undefined
    case 'paragraph':
      return block.theme === '黄砖' && slot === 'cost'
        ? '代价留在这段里。删除这段才会一起去掉。'
        : undefined
    default:
      return undefined
  }
}

export function insertAfterBodySlot(
  blocks: Block[],
  index: number,
  slot: string,
  type: InsertableType,
): BodyEdit {
  const block = blocks[index]
  if (!block || slot === '') return placeAfter(blocks, index, type)

  if (block.type === 'steps') {
    const step = listIndex(slot, 'i', block.items.length)
    if (step == null) return keep(blocks, index)
    if (type === 'steps') {
      const items = [...block.items.slice(0, step + 1), '', ...block.items.slice(step + 1)]
      const next = replaceAt(blocks, index, { ...block, items })
      return { blocks: next, focus: `${index}.i${step + 1}` }
    }
    if (step === block.items.length - 1) return placeAfter(blocks, index, type)
    return splitAfter(
      blocks,
      index,
      { ...block, items: block.items.slice(0, step + 1) },
      [{ ...block, items: block.items.slice(step + 1) }],
      type,
    )
  }

  if (block.type === 'compare') {
    const row = listIndex(slot, 'r', block.rows.length)
    if (row == null) return keep(blocks, index)
    if (row === block.rows.length - 1) return placeAfter(blocks, index, type)
    return splitAfter(
      blocks,
      index,
      { type: 'compare', rows: block.rows.slice(0, row + 1) },
      [{ type: 'compare', rows: block.rows.slice(row + 1) }],
      type,
    )
  }

  return placeAfter(blocks, index, type)
}

function listIndex(slot: string, prefix: string, length: number): number | undefined {
  if (!slot.startsWith(prefix)) return undefined
  const n = Number(slot.slice(prefix.length))
  if (!Number.isInteger(n) || n < 0 || n >= length) return undefined
  return n
}

function replaceAt(blocks: Block[], index: number, block: Block): Block[] {
  return blocks.map((item, i) => (i === index ? block : item))
}

function keep(blocks: Block[], index: number): BodyEdit {
  return { blocks, focus: fieldAnchor(blocks, Math.max(index, 0)) }
}

function dropBlock(blocks: Block[], index: number): BodyEdit {
  const next = removeBlockAt(blocks, index)
  if (next.length === 0) return { blocks: next, focus: '' }
  return { blocks: next, focus: fieldAnchor(next, Math.min(index, next.length - 1)) }
}

function clearField(blocks: Block[], index: number, current: string, cleared: Block, focus: string): BodyEdit {
  if (current === '') return { blocks, focus }
  return { blocks: replaceAt(blocks, index, cleared), focus }
}

function placeAfter(blocks: Block[], index: number, type: InsertableType): BodyEdit {
  const next = insertBlockAfter(blocks, index, type)
  const at = blocks.length === 0 ? 0 : Math.min(Math.max(index, -1), blocks.length - 1) + 1
  return { blocks: next, focus: fieldAnchor(next, at) }
}

function splitAfter(
  blocks: Block[],
  index: number,
  left: Block,
  right: Block[],
  type: InsertableType,
): BodyEdit {
  const next = [...blocks.slice(0, index), left, emptyBlock(type), ...right, ...blocks.slice(index + 1)]
  return { blocks: next, focus: fieldAnchor(next, index + 1) }
}
