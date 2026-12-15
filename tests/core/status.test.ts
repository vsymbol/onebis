import { test, expect } from 'vitest'
import { STAGES, allowsStage, applyStageRecord, sortStudioList, type Stage } from '../../src/core/status.ts'
import { assertStudioListOrder } from '../studioListOrder.ts'

test('sortStudioList：未发布在前、id 倒序，已发布沉底', () => {
  const rows = [
    { id: '01', stage: 'published' as const },
    { id: '03', stage: 'draft' as const },
    { id: '02', stage: 'review' as const },
    { id: '04', stage: 'published' as const },
  ]
  expect(sortStudioList(rows).map((row) => row.id)).toEqual(['03', '02', '04', '01'])
  assertStudioListOrder(sortStudioList(rows))
})

test('阶段矩阵：起草只能到审校，审校和发布可以往回，自身幂等', () => {
  const allowed: Record<Stage, Stage[]> = {
    draft: ['draft', 'review'],
    review: ['draft', 'review', 'published'],
    published: ['draft', 'review', 'published'],
  }
  for (const from of STAGES) {
    for (const to of STAGES) {
      expect(allowsStage(from, to)).toBe(allowed[from].includes(to))
    }
  }
  expect(applyStageRecord({
    from: 'draft',
    to: 'published',
    revision: 'a',
    publishedAt: null,
    publishedRevision: null,
    today: '2026-11-27',
  })).toEqual({ error: 'invalid_transition' })
})

test('进入发布记下当天和当前 revision，离开后保留，再发时刷新', () => {
  expect(applyStageRecord({
    from: 'review',
    to: 'published',
    revision: 'rev-1',
    publishedAt: null,
    publishedRevision: null,
    today: '2026-11-27',
  })).toEqual({ stage: 'published', publishedAt: '2026-11-27', publishedRevision: 'rev-1' })
  expect(applyStageRecord({
    from: 'published',
    to: 'draft',
    revision: 'rev-2',
    publishedAt: '2026-11-27',
    publishedRevision: 'rev-1',
    today: '2026-11-28',
  })).toEqual({ stage: 'draft', publishedAt: '2026-11-27', publishedRevision: 'rev-1' })
  expect(applyStageRecord({
    from: 'published',
    to: 'published',
    revision: 'rev-2',
    publishedAt: '2026-11-27',
    publishedRevision: 'rev-1',
    today: '2026-11-28',
  })).toEqual({ stage: 'published', publishedAt: '2026-11-28', publishedRevision: 'rev-2' })
})
