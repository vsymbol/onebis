import { test, expect } from 'vitest';
import type { Block } from '../../src/core/blocks.ts'
import { LAYOUT_LABEL } from '../../src/core/preview.ts'
import {
  BODY_CONVERT_OPTIONS,
  BODY_INSERT_OPTIONS,
  bodySlots,
  clearOnlySlotHint,
  convertBlockType,
  convertibleText,
  emptyBlock,
  toggleYellowBrick,
  insertAfterBodySlot,
  insertBlockAfter,
  moveBlockRangeTo,
  removeBlockAt,
  removeBodySlot,
  type InsertableType,
} from '../../src/core/bodyList.ts'
import { moveBlockKeyDirection } from '../../web/src/lib/listKeys.ts'

const sample: Block[] = [
  { type: 'paragraph', text: '上了线。' },
  { type: 'heading', text: '订单为什么写在服务器上' },
  { type: 'paragraph', text: '客户端在用户的手机里。' },
  { type: 'figure', file: 'a.jpg', script: '', caption: '' },
  { type: 'paragraph', text: '先确认。', theme: '黄砖', cost: '人回来不等于买成。' },
]

function removed(blocks: Block[], index: number, slot: string) {
  return removeBodySlot(blocks, index, slot).blocks
}

function inserted(blocks: Block[], index: number, slot: string, type: InsertableType) {
  return insertAfterBodySlot(blocks, index, slot, type).blocks
}

test('任何正文块都可整条删除', () => {
  for (let index = 0; index < sample.length; index++) {
    const next = removeBlockAt(sample, index)
    expect(next.length).toBe(sample.length - 1)
    expect(next.includes(sample[index])).toBe(false)
  }
})

test('在后面插入空的段落或小标题', () => {
  const withPara = insertBlockAfter(sample, 1, 'paragraph')
  expect(withPara.length).toBe(6)
  expect(withPara[2]).toEqual({ type: 'paragraph', text: '' })
  expect(withPara[1]?.type).toBe('heading')
  expect(withPara[3]?.type).toBe('paragraph')
  const withHeading = insertBlockAfter(sample, 2, 'heading')
  expect(withHeading[3]).toEqual({ type: 'heading', text: '' })
})

test('插入菜单覆盖全部正文块，含分割线，不含砖和场景', () => {
  expect(BODY_INSERT_OPTIONS.map((row) => row.type)).toEqual([
    'paragraph',
    'section',
    'heading',
    'term',
    'quote',
    'steps',
    'compare',
    'code',
    'divider',
    'figure',
  ])
  expect(BODY_INSERT_OPTIONS.map((row) => row.label)).toEqual([
    LAYOUT_LABEL.paragraph,
    LAYOUT_LABEL.section,
    LAYOUT_LABEL.heading,
    LAYOUT_LABEL.term,
    LAYOUT_LABEL.quote,
    LAYOUT_LABEL.steps,
    LAYOUT_LABEL.compare,
    LAYOUT_LABEL.code,
    LAYOUT_LABEL.divider,
    LAYOUT_LABEL.figure,
  ])
  expect(emptyBlock('section')).toEqual({ type: 'section', no: '', title: '' })
  expect(emptyBlock('paragraph')).toEqual({ type: 'paragraph', text: '' })
  expect(emptyBlock('term')).toEqual({ type: 'term', name: '', text: '' })
  expect(emptyBlock('steps')).toEqual({ type: 'steps', items: [''] })
  expect(emptyBlock('compare')).toEqual({ type: 'compare', rows: [{ left: '', right: '' }] })
  expect(emptyBlock('quote')).toEqual({ type: 'quote', text: '' })
  expect(emptyBlock('code')).toEqual({ type: 'code', text: '' })
  expect(emptyBlock('divider')).toEqual({ type: 'divider' })
  expect(emptyBlock('figure')).toEqual({ type: 'figure', file: '', script: '', caption: '' })
  for (const label of ['黑砖', '黄砖', '灰砖', '场景']) {
    expect(BODY_INSERT_OPTIONS.some((row) => String(row.label) === label), label).toBe(false)
  }
  const withDivider = insertBlockAfter(sample, 0, 'divider')
  expect(withDivider[1]).toEqual({ type: 'divider' })
  expect(inserted(sample, 0, '', 'divider')[1]).toEqual({ type: 'divider' })
})

test('更换类型的候选覆盖全部文字模块，不含配图和分割线', () => {
  expect(BODY_CONVERT_OPTIONS.map((row) => row.type)).toEqual([
    'paragraph',
    'section',
    'heading',
    'term',
    'quote',
    'steps',
    'compare',
    'code',
  ])
  expect(BODY_CONVERT_OPTIONS.map((row) => row.label)).toEqual(
    BODY_INSERT_OPTIONS.filter((row) => row.type !== 'figure' && row.type !== 'divider').map((row) => row.label),
  )
  for (const row of BODY_CONVERT_OPTIONS) {
    const source: Block = row.type === 'paragraph' ? { type: 'heading', text: '文字' } : { type: 'paragraph', text: '文字' }
    const converted = convertBlockType(source, row.type)
    expect(converted, row.type).not.toBeNull()
    expect(convertibleText(converted!), row.type).not.toBeNull()
  }
  expect(BODY_CONVERT_OPTIONS.some((row) => row.type === 'figure')).toBe(false)
  expect(BODY_CONVERT_OPTIONS.some((row) => String(row.type) === 'divider')).toBe(false)
})

test('连续段落各自删除、各自插入', () => {
  const blocks: Block[] = [
    { type: 'paragraph', text: '一。' },
    { type: 'paragraph', text: '二。' },
    { type: 'paragraph', text: '后。' },
  ]
  expect(removed(blocks, 0, '')).toEqual([
    { type: 'paragraph', text: '二。' },
    { type: 'paragraph', text: '后。' },
  ])
  expect(removed([{ type: 'paragraph', text: '只一段。' }], 0, '')).toEqual([])
  expect(inserted(blocks, 1, '', 'paragraph')).toEqual([
    { type: 'paragraph', text: '一。' },
    { type: 'paragraph', text: '二。' },
    { type: 'paragraph', text: '' },
    { type: 'paragraph', text: '后。' },
  ])
  expect(insertAfterBodySlot(blocks, 0, '', 'heading').blocks[1]).toEqual({ type: 'heading', text: '' })
})

test('黄砖和名词：主格删除整块，次格清空后仍留空格', () => {
  const brick: Block[] = [
    { type: 'paragraph', text: '先确认。', theme: '黄砖', cost: '人回来不等于买成。' },
    { type: 'paragraph', text: '后。' },
  ]
  expect(removed(brick, 0, 'text')).toEqual([{ type: 'paragraph', text: '后。' }])
  expect(removed(brick, 0, 'cost')).toEqual([
    { type: 'paragraph', text: '先确认。', theme: '黄砖', cost: '' },
    { type: 'paragraph', text: '后。' },
  ])
  const emptyCost: Block[] = [{ type: 'paragraph', text: '先确认。', theme: '黄砖', cost: '' }]
  expect(removeBodySlot(emptyCost, 0, 'cost').blocks).toBe(emptyCost)
  expect(insertAfterBodySlot(brick, 0, 'cost', 'paragraph').focus).toBe('1')
  expect(toggleYellowBrick(brick[0]!)).toEqual({ type: 'paragraph', text: '先确认。', cost: '人回来不等于买成。' })
  expect(toggleYellowBrick({ type: 'paragraph', text: '先确认。', cost: '人回来不等于买成。' })).toEqual(brick[0])

  const term: Block[] = [{ type: 'term', name: '同步返回', text: '付款页把人送回来。' }]
  expect(removed(term, 0, 'name')).toEqual([])
  expect(removed(term, 0, 'text')).toEqual([{ type: 'term', name: '同步返回', text: '' }])
  const emptyText: Block[] = [{ type: 'term', name: '同步返回', text: '' }]
  expect(removeBodySlot(emptyText, 0, 'text').blocks).toBe(emptyText)
})

test('次格删除置灰的提示文案', () => {
  const term: Block = { type: 'term', name: '同步返回', text: '付款页把人送回来。' }
  const yellow: Block = { type: 'paragraph', text: '先确认。', theme: '黄砖', cost: '人回来不等于买成。' }
  expect(clearOnlySlotHint(term, 'text')).toBe('释义和名词在同一条里。删除名词才会整条去掉。')
  expect(clearOnlySlotHint(yellow, 'cost')).toBe('代价留在这段里。删除这段才会一起去掉。')
  expect(clearOnlySlotHint(term, 'name')).toBe(undefined)
  expect(clearOnlySlotHint(yellow, 'text')).toBe(undefined)
  expect(clearOnlySlotHint({ type: 'paragraph', text: '段落。' }, '')).toBe(undefined)
})

test('凡「删除等于没删」的格子都有置灰提示，真删除的格子没有', () => {
  const blocks: Block[] = [
    { type: 'section', no: '', title: '' },
    { type: 'term', name: '', text: '' },
    { type: 'paragraph', text: '', theme: '黄砖', cost: '' },
    { type: 'heading', text: '' },
    { type: 'paragraph', text: '' },
    {
      type: 'compare',
      rows: [
        { left: '', right: '' },
        { left: '', right: '' },
      ],
    },
    { type: 'steps', items: ['', ''] },
    { type: 'quote', text: '' },
    { type: 'divider' },
    { type: 'figure', file: 'a.jpg', script: '', caption: '' },
  ]
  for (const block of blocks) {
    for (const slot of bodySlots(block)) {
      const listed: Block[] = [{ type: 'paragraph', text: '前一行。' }, block]
      const { blocks: next } = removeBodySlot(listed, 1, slot)
      const noop = next === listed
      expect(clearOnlySlotHint(block, slot) != null, `${block.type}.${slot}`).toBe(noop)
    }
  }
})

test('黄砖上插入接在整块后面，不拆开判断和代价', () => {
  const blocks: Block[] = [
    { type: 'paragraph', text: '先确认。', theme: '黄砖', cost: '人回来不等于买成。' },
    { type: 'paragraph', text: '后。' },
  ]
  const added = { type: 'paragraph', text: '' } as const
  expect(inserted(blocks, 0, 'text', 'paragraph')).toEqual([
    blocks[0],
    added,
    { type: 'paragraph', text: '后。' },
  ])
  expect(inserted(blocks, 0, 'cost', 'paragraph')).toEqual([
    blocks[0],
    added,
    { type: 'paragraph', text: '后。' },
  ])
})

test('步骤各条用同一套删除；插入步骤加在这一条后面', () => {
  const two: Block[] = [{ type: 'steps', items: ['听完', '再开口'] }, { type: 'paragraph', text: '后。' }]
  expect(removed(two, 0, 'i0')).toEqual([
    { type: 'steps', items: ['再开口'] },
    { type: 'paragraph', text: '后。' },
  ])
  expect(removed([{ type: 'steps', items: ['听完'] }], 0, 'i0')).toEqual([])
  expect(inserted(two, 0, 'i0', 'steps')).toEqual([
    { type: 'steps', items: ['听完', '', '再开口'] },
    { type: 'paragraph', text: '后。' },
  ])
  expect(insertAfterBodySlot(two, 0, 'i0', 'steps').focus).toBe('0.i1')
  expect(inserted(two, 0, 'i1', 'paragraph')).toEqual([
    { type: 'steps', items: ['听完', '再开口'] },
    { type: 'paragraph', text: '' },
    { type: 'paragraph', text: '后。' },
  ])
  expect(inserted(two, 0, 'i0', 'heading')).toEqual([
    { type: 'steps', items: ['听完'] },
    { type: 'heading', text: '' },
    { type: 'steps', items: ['再开口'] },
    { type: 'paragraph', text: '后。' },
  ])
})

test('无序列表的插入与删除保持无序标记', () => {
  const list: Block[] = [{ type: 'steps', items: ['甲', '乙'], ordered: false }]
  const added = insertAfterBodySlot(list, 0, 'i0', 'steps')
  expect(added.blocks[0]).toEqual({ type: 'steps', items: ['甲', '', '乙'], ordered: false })
  const removedOne = removeBodySlot(list, 0, 'i0')
  expect(removedOne.blocks[0]).toEqual({ type: 'steps', items: ['乙'], ordered: false })
})

test('整段搬移：落到紧邻下/上方与交换一致，跨组搬移不回跳，落点在自身区间或越界时不动', () => {
  const paragraphs: Block[] = [
    { type: 'paragraph', text: '甲。' },
    { type: 'paragraph', text: '乙。' },
  ]
  const steps: Block = { type: 'steps', items: ['听完', '再开口'], ordered: false }
  const figure: Block = { type: 'figure', file: 'a.jpg', script: '', caption: '图' }
  const blocks = [...paragraphs, steps, figure]
  // 向下：落在紧邻组之后
  const down = moveBlockRangeTo(blocks, 0, 1, 3)
  expect(down.blocks).toEqual([steps, paragraphs[0], paragraphs[1], figure])
  expect(down.focus).toBe('1')
  // 向上：落在紧邻组之前
  const up = moveBlockRangeTo(blocks, 3, 3, 2)
  expect(up.blocks).toEqual([paragraphs[0], paragraphs[1], figure, steps])
  expect(up.focus).toBe('2')
  // 跨组搬移
  const far = moveBlockRangeTo(blocks, 0, 1, 4)
  expect(far.blocks).toEqual([steps, figure, paragraphs[0], paragraphs[1]])
  expect(far.focus).toBe('2')
  // 落点在自身区间内时原样返回
  const still = moveBlockRangeTo(blocks, 0, 1, 2)
  expect(still.blocks).toBe(blocks)
  expect(still.focus).toBe('0')
  // 越界不动
  expect(moveBlockRangeTo(blocks, 0, 1, 9).blocks).toBe(blocks)
  expect(moveBlockRangeTo(blocks, 2, 9, 0).blocks).toBe(blocks)
  const empty: Block[] = []
  expect(moveBlockRangeTo(empty, 0, 0, 1).blocks).toBe(empty)
  expect(moveBlockRangeTo(empty, 0, 0, 1).focus).toBe('')
})

test('「转为」在文字块之间搬运文字，语义块不参与', () => {
  expect(convertibleText({ type: 'paragraph', text: '甲。' })).toBe('甲。')
  expect(convertibleText({ type: 'heading', text: '标题' })).toBe('标题')
  expect(convertibleText({ type: 'term', name: '名词', text: '释义' })).toBe('释义')
  expect(convertibleText({ type: 'term', name: '名词', text: '' })).toBe('名词')
  expect(convertibleText({ type: 'steps', items: ['', '乙'] })).toBe('乙')
  expect(convertibleText({ type: 'compare', rows: [{ left: '甲', right: '乙' }] })).toBe('甲')
  expect(convertibleText({ type: 'section', no: '01', title: '章节' })).toBe('章节')
  expect(convertibleText({ type: 'divider' })).toBeNull()
  expect(convertibleText({ type: 'figure', file: 'a.jpg', script: '', caption: '' })).toBeNull()
  expect(convertBlockType({ type: 'paragraph', text: '甲。' }, 'figure')).toBeNull()
  expect(convertBlockType({ type: 'paragraph', text: '甲。' }, 'section')).toEqual({ type: 'section', no: '', title: '甲。' })
  expect(convertBlockType({ type: 'paragraph', text: '甲。' }, 'compare')).toEqual({
    type: 'compare',
    rows: [{ left: '甲。', right: '' }],
  })

  const para: Block = { type: 'paragraph', text: '甲。' }
  expect(convertBlockType(para, 'heading')).toEqual({ type: 'heading', text: '甲。' })
  expect(convertBlockType(para, 'quote')).toEqual({ type: 'quote', text: '甲。' })
  expect(convertBlockType(para, 'code')).toEqual({ type: 'code', text: '甲。' })
  expect(convertBlockType(para, 'term')).toEqual({ type: 'term', name: '', text: '甲。' })
  expect(convertBlockType(para, 'steps')).toEqual({ type: 'steps', items: ['甲。'] })
  expect(convertBlockType(para, 'paragraph')).toBeNull()
  expect(convertBlockType({ type: 'steps', items: ['乙'] }, 'paragraph')).toEqual({ type: 'paragraph', text: '乙' })
  expect(convertBlockType({ type: 'term', name: '名词', text: '释义' }, 'paragraph')).toEqual({
    type: 'paragraph',
    text: '释义',
  })
  expect(convertBlockType(para, 'paragraph')).toBeNull()
})

test('⌃⇧↑/↓ 才算移动段落键，⌘⇧/⌥ 组合不算', () => {
  const base = { ctrlKey: true, metaKey: false, altKey: false, shiftKey: true }
  expect(moveBlockKeyDirection({ ...base, key: 'ArrowUp' })).toBe(-1)
  expect(moveBlockKeyDirection({ ...base, key: 'ArrowDown' })).toBe(1)
  expect(moveBlockKeyDirection({ ...base, key: 'ArrowLeft' })).toBe(0)
  expect(moveBlockKeyDirection({ ...base, key: 'ArrowUp', shiftKey: false })).toBe(0)
  expect(moveBlockKeyDirection({ ...base, key: 'ArrowUp', metaKey: true })).toBe(0)
  expect(moveBlockKeyDirection({ ...base, key: 'ArrowUp', altKey: true })).toBe(0)
  expect(moveBlockKeyDirection({ key: 'ArrowUp', ctrlKey: false, metaKey: false, altKey: false, shiftKey: true })).toBe(0)
})

test('黄砖、名词、步骤、对照、段落作为一块交换时内部不拆开', () => {
  const judgment: Block = { type: 'paragraph', text: '先确认。', theme: '黄砖', cost: '人回来不等于买成。' }
  const term: Block = { type: 'term', name: '同步返回', text: '付款页把人送回来。' }
  const steps: Block = { type: 'steps', items: ['听完', '再开口'], ordered: false }
  const compare: Block = {
    type: 'compare',
    rows: [
      { left: '甲', right: '乙' },
      { left: '丙', right: '丁' },
    ],
  }
  const opening: Block = { type: 'paragraph', text: '一。' }
  const tail: Block = { type: 'paragraph', text: '后。' }
  const blocks = [opening, judgment, term, steps, compare, tail]
  const moved = moveBlockRangeTo(blocks, 0, 0, 2)
  expect(moved.focus).toBe('1')
  expect(moved.blocks[0]).toEqual(judgment)
  expect(moved.blocks[1]).toEqual(opening)
  const fromTail = moveBlockRangeTo(blocks, 5, 5, 4)
  expect(fromTail.focus).toBe('4')
  expect(fromTail.blocks[4]).toEqual(tail)
  expect(fromTail.blocks[5]).toEqual(compare)
  expect(moveBlockRangeTo(blocks, 3, 3, 2).blocks[2]).toEqual(steps)
})

test('对照表多行时可删一行；中间插入会拆表', () => {
  const two: Block[] = [
    {
      type: 'compare',
      rows: [
        { left: '甲', right: '乙' },
        { left: '丙', right: '丁' },
      ],
    },
  ]
  expect(removed(two, 0, 'r1')).toEqual([{ type: 'compare', rows: [{ left: '甲', right: '乙' }] }])
  expect(removed([{ type: 'compare', rows: [{ left: '甲', right: '乙' }] }], 0, 'r0')).toEqual([])
  expect(inserted(two, 0, 'r0', 'paragraph')).toEqual([
    { type: 'compare', rows: [{ left: '甲', right: '乙' }] },
    { type: 'paragraph', text: '' },
    { type: 'compare', rows: [{ left: '丙', right: '丁' }] },
  ])
  expect(inserted(two, 0, 'r1', 'paragraph')).toEqual([
    two[0],
    { type: 'paragraph', text: '' },
  ])
})
