import { test, expect } from 'vitest';
import { renderStudioBlocks, type Block } from '../../src/core/blocks.ts'
import {
  HEAD_DIGEST,
  bodyFieldMarks,
  openingLeadIndex,
  promptFieldName,
  fieldAnchor,
  fieldHits,
  issueAnchor,
  neighborHits,
  writeFieldName,
} from '../../src/core/preview.ts'

function previewAnchors(html: string): string[] {
  return [...html.matchAll(/data-preview="([^"]+)"/g)].map((m) => m[1]);
}

const mixed: Block[] = [
  { type: 'paragraph', text: '上了线。' },
  { type: 'figure', file: 'a.jpg', title: '', script: '', caption: '摊开手机。' },
  { type: 'term', name: '同步返回', text: '付款页把人送回来。' },
  { type: 'compare', rows: [{ left: '当场能说', right: '事后再补' }] },
  { type: 'paragraph', text: '先确认。', theme: '黄砖', cost: '人回来不等于买成。' },
  { type: 'steps', items: ['听完', '再开口'] },
  { type: 'paragraph', text: '后面的段。' },
]

test('格子锚点与中栏编辑位一致', () => {
  const hits = fieldHits(mixed)
  expect(hits.map((h) => h.anchor)).toEqual([
    '0',
    '1',
    '1.caption',
    '2.name',
    '2.text',
    '3.r0l',
    '3.r0r',
    '4',
    '4.cost',
    '5.i0',
    '5.i1',
    '6',
  ])
})

test('工作室预览只打格子锚点，和编辑位一样多', () => {
  const marks = [...new Set(previewAnchors(renderStudioBlocks(mixed)))].sort()
  const fields = [...new Set(fieldHits(mixed).map((h) => h.anchor))].sort()
  expect(marks).toEqual(fields)
  expect(renderStudioBlocks(mixed).includes('data-preview="0.k"')).toBe(false)
})

test('删块插入后落到那一块的第一格', () => {
  expect(fieldAnchor(mixed, 0)).toBe('0')
  expect(fieldAnchor(mixed, 1)).toBe('1')
  expect(fieldAnchor(mixed, 2)).toBe('2.name')
  expect(fieldAnchor(mixed, 3)).toBe('3.r0l')
  expect(fieldAnchor(mixed, 6)).toBe('6')
})

test('客观问题落到摘要或对应正文，未知编辑意见不猜位置', () => {
  const article = {
    title: '题目落在不写的体裁里吗',
    digest: '请立即下载例记。',
    blocks: [
      { type: 'paragraph' as const, text: '有问题加我微信 abcde' },
      { type: 'paragraph' as const, text: '登陆之后去改订单。' },
    ],
  }
  expect(issueAnchor({ code: 'unknown-editorial-opinion' }, article)).toBe(undefined)
  expect(issueAnchor({ code: 'download-cta' }, article)).toBe(HEAD_DIGEST)
  expect(issueAnchor({ code: 'wechat-contact' }, article)).toBe('0')
  expect(issueAnchor({ code: 'banned-typo-account' }, article)).toBe('1')
  expect(issueAnchor(
    { code: 'banned-typo-account' },
    { title: '题', digest: '', blocks: [{ type: 'paragraph', text: '登陆之后去改订单。' }] },
  )).toBe('0')
})

test('名词释义、对照、黄砖、步骤的标记', () => {
  expect(bodyFieldMarks(mixed)).toEqual([
    { anchor: '0', layout: '段落' },
    { anchor: '1', layout: '配图' },
    { anchor: '2.name', layout: '名词' },
    { anchor: '2.text' },
    { anchor: '3.r0l', layout: '对照' },
    { anchor: '3.r0r' },
    { anchor: '4', layout: '段落' },
    { anchor: '4.cost' },
    { anchor: '5.i0', layout: '步骤' },
    { anchor: '5.i1' },
    { anchor: '6', layout: '段落' },
  ])
})

test('写稿栏位：开篇第一段和黄砖判断不写在页边上', () => {
  const blocks: Block[] = [
    { type: 'figure', file: 'a.jpg', title: '', script: '', caption: '' },
    { type: 'paragraph', text: '上了线。' },
    { type: 'paragraph', text: '第二段。' },
    { type: 'section', no: '01', title: '章' },
    { type: 'paragraph', text: '章后。' },
  ]
  expect(openingLeadIndex(blocks)).toBe(1)
  expect(promptFieldName(blocks[1]!, '1', true)).toBe('场景')
  expect(promptFieldName(blocks[2]!, '2', false)).toBeUndefined()
  expect(promptFieldName(blocks[4]!, '4', false)).toBeUndefined()
  expect(promptFieldName({ type: 'paragraph', text: '先确认。', theme: '黄砖', cost: '代价' }, '4', false)).toBe('判断')
  expect(promptFieldName({ type: 'paragraph', text: '先确认。', theme: '黄砖', cost: '代价' }, '4.cost', false)).toBe('代价')
  expect(promptFieldName({ type: 'paragraph', text: '甲。' }, '0', false)).toBeUndefined()
})

test('给模型的字段名跟格子职责走，不跟排版标签是否显示走', () => {
  const hits = fieldHits([
    { type: 'paragraph', text: '甲。' },
    { type: 'paragraph', text: '乙。' },
    { type: 'steps', items: ['听完', '再开口'] },
    { type: 'paragraph', text: '开篇。' },
    { type: 'paragraph', text: '随后段。' },
  ])
  expect(writeFieldName(hits[0]!.kind)).toBe('段落')
  expect(writeFieldName(hits[1]!.kind)).toBe('段落')
  expect(writeFieldName(hits[2]!.kind)).toBe('步骤')
  expect(writeFieldName(hits[3]!.kind)).toBe('步骤')
  expect(writeFieldName(hits[4]!.kind)).toBe('段落')
  expect(writeFieldName(hits[5]!.kind)).toBe('段落')
})

test('邻格跳过配图和空格', () => {
  const hits = fieldHits(mixed)
  expect(neighborHits(hits, '0')).toEqual({ after: '同步返回' })
  expect(neighborHits(hits, '2.name')).toEqual({ before: '上了线。', after: '付款页把人送回来。' })
  expect(neighborHits(hits, '6')).toEqual({ before: '再开口' })
  expect(neighborHits(hits, 'missing')).toEqual({})
})
