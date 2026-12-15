import { test, expect } from 'vitest';
import { applyHunks, diffHunks, inlineDiffPair, sentencePieces } from '../../src/llm/diff.ts'

function roundtrip(before: string, after: string): void {
  const hunks = diffHunks(before, after)
  const all = hunks.map(() => true)
  const none = hunks.map(() => false)
  expect(applyHunks(before, hunks, all)).toBe(after)
  expect(applyHunks(before, hunks, none)).toBe(before)
}

test('无改动时差异块为空', () => {
  expect(diffHunks('同一句。', '同一句。')).toEqual([])
})

test('空栏起草全部记为一个新增块', () => {
  expect(diffHunks('', '新写的句子。')).toEqual([{ at: 0, del: '', ins: '新写的句子。' }])
  roundtrip('', '新写的句子。')
})

test('修改按完整句子成块，不再把字词碎片作为采纳项', () => {
  const before = '保存会先写临时文件。写入结束后替换正式文件。读取时校验内容。'
  const after = '保存会先把完整内容写进临时文件。写入结束后替换正式文件。读取时逐字校验内容。'
  const hunks = diffHunks(before, after)
  expect(hunks).toHaveLength(2)
  expect(hunks[0]).toEqual({
    at: 0,
    del: '保存会先写临时文件。',
    ins: '保存会先把完整内容写进临时文件。',
  })
  expect(hunks[1]?.del).toBe('读取时校验内容。')
  expect(hunks[1]?.ins).toBe('读取时逐字校验内容。')
  roundtrip(before, after)
})

test('连续改动的句子合成一块，未改动句子分隔差异块', () => {
  const before = '第一句旧。第二句旧。第三句不变。第四句旧。'
  const after = '第一句新。第二句新。第三句不变。第四句新。'
  const hunks = diffHunks(before, after)
  expect(hunks).toHaveLength(2)
  expect(hunks[0]?.del).toBe('第一句旧。第二句旧。')
  expect(hunks[0]?.ins).toBe('第一句新。第二句新。')
  expect(hunks[1]?.del).toBe('第四句旧。')
  roundtrip(before, after)
})

test('段落边界与换行在采纳后保持原样', () => {
  const before = '第一段旧句。\n\n第二段不变。\n第三段旧句。'
  const after = '第一段新句。\n\n第二段不变。\n第三段新句。'
  const hunks = diffHunks(before, after)
  expect(hunks).toHaveLength(2)
  expect(hunks[0]?.del).toContain('第一段旧句。')
  expect(hunks[1]?.del).toContain('第三段旧句。')
  roundtrip(before, after)
})

test('只删或只增也是完整差异块', () => {
  expect(diffHunks('保留这句。删掉这句。', '保留这句。')).toEqual([
    { at: 5, del: '删掉这句。', ins: '' },
  ])
  expect(diffHunks('保留这句。', '保留这句。新增一句。')).toEqual([
    { at: 5, del: '', ins: '新增一句。' },
  ])
})

test('差异块起点指向原文位置，部分采纳不会错位', () => {
  const before = '同字开头。中段不变。同字结尾。'
  const after = '同字开头！改了开头。中段不变。同字结尾？'
  const hunks = diffHunks(before, after)
  for (const hunk of hunks) {
    expect([...before].slice(hunk.at, hunk.at + [...hunk.del].length).join('')).toBe(hunk.del)
  }
  const onlyFirst = hunks.map((_, index) => index === 0)
  const merged = applyHunks(before, hunks, onlyFirst)
  expect(merged).not.toBe(before)
  expect(merged).not.toBe(after)
  roundtrip(before, after)
})

test('十处分隔的修改生成十个句子块，并可逐块采纳', () => {
  const beforeRows = Array.from({ length: 10 }, (_, index) => [
    `第 ${index + 1} 条不变。`,
    `第 ${index + 1} 条旧表述。`,
  ]).flat()
  const afterRows = beforeRows.map((text) => text.replace('旧表述', '新表述'))
  const before = beforeRows.join('')
  const after = afterRows.join('')
  const hunks = diffHunks(before, after)
  expect(hunks).toHaveLength(10)
  hunks.forEach((hunk, index) => {
    expect(hunk.del).toBe(`第 ${index + 1} 条旧表述。`)
    expect(hunk.ins).toBe(`第 ${index + 1} 条新表述。`)
  })
  const picked = hunks.map((_, index) => index % 2 === 0)
  const merged = applyHunks(before, hunks, picked)
  expect(merged).toContain('第 1 条新表述。')
  expect(merged).toContain('第 2 条旧表述。')
  roundtrip(before, after)
})

test('生成标记按句子切分，并去掉空白和重复', () => {
  expect(sentencePieces('  第一句。\n第一句。第二句。  ')).toEqual(['第一句。', '第二句。'])
})

test('没有句子边界的长文本仍可完整往返', () => {
  const before = '旧'.repeat(4000)
  const after = '新'.repeat(4100)
  expect(diffHunks(before, after)).toEqual([{ at: 0, del: before, ins: after }])
  roundtrip(before, after)
})

test('句内词级差异只标改动的词段，整句重写和纯增删不打碎块', () => {
  const localEdit = inlineDiffPair(
    '\n一人应用：如何构建用户支付链路？最关键的一步应该是扣款吧\n\n',
    '一人应用：如何构建用户支付链路？最关键的一步其实是到账\n',
  )
  expect(localEdit.del).toEqual([
    { text: '一人应用：如何构建用户支付链路？最关键的一步', changed: false },
    { text: '应该是扣款吧', changed: true },
  ])
  expect(localEdit.ins).toEqual([
    { text: '一人应用：如何构建用户支付链路？最关键的一步', changed: false },
    { text: '其实是到账', changed: true },
  ])

  const englishBridge = inlineDiffPair(
    'Verify the webhook signature before updating order status in the database.',
    'Verify the callback token before updating order status in the database.',
  )
  expect(englishBridge.del).toEqual([
    { text: 'Verify the ', changed: false },
    { text: 'webhook signature', changed: true },
    { text: ' before updating order status in the database.', changed: false },
  ])
  expect(englishBridge.ins).toEqual([
    { text: 'Verify the ', changed: false },
    { text: 'callback token', changed: true },
    { text: ' before updating order status in the database.', changed: false },
  ])

  const fullRewrite = inlineDiffPair('今天在二楼讨论接口签名问题。', '明早去公园买两杯冰美式。')
  expect(fullRewrite.del).toEqual([{ text: '今天在二楼讨论接口签名问题。', changed: false }])
  expect(fullRewrite.ins).toEqual([{ text: '明早去公园买两杯冰美式。', changed: false }])

  const insertOnly = inlineDiffPair('', '新增的一整句。')
  expect(insertOnly.del).toEqual([])
  expect(insertOnly.ins).toEqual([{ text: '新增的一整句。', changed: false }])
})
