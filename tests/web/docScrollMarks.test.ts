import { expect, test } from 'vitest'
import { layoutScrollMarks } from '../../web/src/desk/DocScrollMarks.tsx'
import type { OutlineSection } from '../../web/src/desk/outline.ts'

const sections: readonly OutlineSection[] = [
  { anchor: 'head.title', title: '标题' },
  { anchor: '0', title: '第一节', no: '01' },
  { anchor: '2', title: '第二节', no: '02' },
  { anchor: '4', title: '第三节', no: '03' },
]

test('章节刻度按内容总高映射到滚动轨道，并夹在轨道范围内', () => {
  const tops = new Map([
    ['head.title', 0],
    ['0', 1000],
    ['2', 2000],
    ['4', 6000],
  ])
  const marks = layoutScrollMarks(sections, tops, 800, 4000)
  expect(marks).toEqual([
    { anchor: 'head.title', y: 0 },
    { anchor: '0', y: 200 },
    { anchor: '2', y: 400 },
    { anchor: '4', y: 800 },
  ])
})

test('内容放得下时不显示任何刻度，缺失锚点的章节直接跳过', () => {
  expect(layoutScrollMarks(sections, new Map([['0', 10]]), 800, 802)).toEqual([])
  const marks = layoutScrollMarks(sections, new Map([['head.title', 0], ['2', 2000]]), 800, 4000)
  expect(marks.map((mark) => mark.anchor)).toEqual(['head.title', '2'])
})