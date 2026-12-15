import { expect, test } from 'vitest'
import {
  DRAFT_MAX_AGE_MS,
  REVISION_HISTORY_LIMIT,
  REVISION_MAX_AGE_MS,
  acceptPending,
  cleanupRevisions,
  emptyRevisionBook,
  fingerprintSnapshot,
  labeledText,
  prependRevision,
  recoveryOffer,
  renameRevision,
  revisionAge,
  withPending,
  withSaved,
} from '../../src/core/revisions.ts'

test('未保存稿和当前稿不同才提示恢复，服务端变过则标成冲突', () => {
  const book = withPending(emptyRevisionBook('doc'), '本地这一版', '服务端这一版', 10, 'p1')
  const offer = recoveryOffer(book, '服务端这一版')
  expect(offer.pending?.snapshot).toBe('本地这一版')
  expect(offer.conflict).toBe(false)
  expect(recoveryOffer(book, '别人改过的稿').conflict).toBe(true)
  expect(recoveryOffer(book, '本地这一版').pending).toBeNull()
})

test('继续写时保留最初的服务端指纹，写回一致则清掉未保存稿', () => {
  let book = withPending(emptyRevisionBook('doc'), '第二句', '第一句', 10, 'p1')
  const base = book.pending?.baseFingerprint
  book = withPending(book, '第三句', '已经不是第一句', 20, 'p2')
  expect(book.pending?.id).toBe('p1')
  expect(book.pending?.baseFingerprint).toBe(base)
  expect(book.pending?.snapshot).toBe('第三句')
  book = withPending(book, '第一句', '第一句', 30, 'p3')
  expect(book.pending).toBeNull()
})

test('保存并进版本，一分钟内的连续保存合成一条，满额丢掉最旧的', () => {
  let book = withSaved(emptyRevisionBook('doc'), { n: 1 }, 0, 'a')
  book = withSaved(book, { n: 2 }, 1_000, 'b')
  expect(book.pending).toBeNull()
  expect(book.history).toHaveLength(1)
  expect(book.history[0]).toMatchObject({ id: 'a', snapshot: { n: 2 } })
  book = withSaved(book, { n: 2 }, 120_000, 'c')
  expect(book.history).toHaveLength(1)

  book = emptyRevisionBook('doc')
  for (let i = 0; i < REVISION_HISTORY_LIMIT + 1; i += 1) {
    book = withSaved(book, { n: i }, i * 120_000, `id-${i}`)
  }
  expect(book.history).toHaveLength(REVISION_HISTORY_LIMIT)
  expect(book.history[0]?.snapshot).toEqual({ n: REVISION_HISTORY_LIMIT })
  expect(book.history.at(-1)?.snapshot).toEqual({ n: 1 })
})

test('未保存稿放进版本列表时不盖掉最近一次保存', () => {
  let book = withSaved(emptyRevisionBook('doc'), { n: 1 }, 0, 'saved')
  book = prependRevision(book, {
    id: 'local',
    at: 1_000,
    baseFingerprint: fingerprintSnapshot({ n: 1 }),
    snapshot: { n: 9 },
  })
  expect(book.history.map((row) => row.snapshot)).toEqual([{ n: 9 }, { n: 1 }])
  book = prependRevision(book, {
    id: 'again',
    at: 2_000,
    baseFingerprint: 'x',
    snapshot: { n: 9 },
  })
  expect(book.history).toHaveLength(2)
})

test('超过七天的未保存稿不再恢复，时间分成刚刚、分钟、小时、天和日期', () => {
  const rev = { id: 'a', at: 0, baseFingerprint: 'b', snapshot: 1 }
  expect(acceptPending(rev, DRAFT_MAX_AGE_MS)).toEqual(rev)
  expect(acceptPending(rev, DRAFT_MAX_AGE_MS + 1)).toBeNull()
  expect(revisionAge(0, 0)).toEqual({ kind: 'now' })
  expect(revisionAge(0, 60_000)).toEqual({ kind: 'minute', n: 1 })
  expect(revisionAge(0, 3_600_000)).toEqual({ kind: 'hour', n: 1 })
  expect(revisionAge(0, 86_400_000)).toEqual({ kind: 'day', n: 1 })
  expect(revisionAge(0, 7 * 86_400_000)).toEqual({ kind: 'date' })
})

test('对照文本跳过空字段', () => {
  expect(labeledText([{ label: '标题', text: '一句' }, { label: '摘要', text: '  ' }, { label: '正文', text: '两句' }])).toBe(
    '标题\n一句\n\n正文\n两句',
  )
})

test('超过九十天的未锁定版本在下次保存时清掉', () => {
  const now = 200 * 86_400_000
  let book = withSaved(emptyRevisionBook('doc'), { n: 1 }, now - REVISION_MAX_AGE_MS - 1, 'old')
  book = withSaved(book, { n: 2 }, now, 'new')
  expect(book.history.map((row) => row.id)).toEqual(['new'])
})

test('命名即锁定，超出数量上限时也不自动删除', () => {
  let book = emptyRevisionBook('doc')
  for (let i = 0; i < REVISION_HISTORY_LIMIT; i += 1) {
    book = withSaved(book, { n: i }, i * 120_000, `id-${i}`)
  }
  const oldest = book.history.at(-1)
  expect(oldest).toBeTruthy()
  book = renameRevision(book, oldest?.id ?? '', '  定稿  ')
  const named = book.history.find((row) => row.id === oldest?.id)
  expect(named?.name).toBe('定稿')
  expect(named?.locked).toBe(true)

  book = withSaved(book, { n: REVISION_HISTORY_LIMIT }, REVISION_HISTORY_LIMIT * 120_000, 'next')
  expect(book.history).toHaveLength(REVISION_HISTORY_LIMIT)
  expect(book.history.some((row) => row.id === oldest?.id)).toBe(true)
})

test('手动清理只删未命名版本', () => {
  let book = withSaved(emptyRevisionBook('doc'), { n: 1 }, 0, 'a')
  book = withSaved(book, { n: 2 }, 120_000, 'b')
  book = withSaved(book, { n: 3 }, 240_000, 'c')
  book = renameRevision(book, 'b', '保留版')
  const result = cleanupRevisions(book)
  expect(result.removed).toBe(2)
  expect(result.book.history.map((row) => row.id)).toEqual(['b'])
})
