import { expect, test } from 'vitest'
import {
  appendRevision,
  nextPendingIndex,
  proposalsFromDrafts,
  rejectProposal,
  viewedText,
} from '../../src/llm/proposals.ts'

test('有原文的写入是待更新，空栏是待写入，继续修改留下新版', () => {
  const rows = proposalsFromDrafts(
    [{ id: 'clarify' }, { id: 'shorten' }],
    ['甲。', '乙。'],
    '旧。',
    '短一点',
  )
  expect(rows.map((row) => row.kind)).toEqual(['update', 'update'])
  expect(rows.every((row) => row.status === 'pending')).toBe(true)
  expect(viewedText(rows[0]!)).toBe('甲。')
  const revised = appendRevision(rows[0]!, '丙。', '再短')
  expect(revised.versions.map((version) => version.text)).toEqual(['甲。', '丙。'])
  expect(revised.viewing).toBe(1)
  expect(viewedText(revised)).toBe('丙。')
  expect(revised.status).toBe('pending')

  const created = proposalsFromDrafts([{ id: 'clarify' }], ['新。'], '  ', '')
  expect(created[0]?.kind).toBe('create')
})

test('拒绝一条之后转到下一条仍待决定的提案', () => {
  const rows = proposalsFromDrafts([{ id: 'a' }, { id: 'b' }], ['甲', '乙'], '旧', '')
  const rejected = rows.map((row, index) => (index === 0 ? rejectProposal(row) : row))
  expect(rejected[0]?.status).toBe('rejected')
  expect(nextPendingIndex(rejected, 0)).toBe(1)
  expect(nextPendingIndex([rejectProposal(rows[0]!)], 0)).toBe(-1)
})
