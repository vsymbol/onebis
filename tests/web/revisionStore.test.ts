// @vitest-environment node
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, expect, test } from 'vitest'
import type { Revision } from '../../src/core/revisions.ts'
import { RevisionPanel } from '../../web/src/editor/RevisionPanel.tsx'
import type { RevisionUi } from '../../web/src/editor/useRevisionBook.ts'
import { LocaleProvider } from '../../web/src/lib/locale.tsx'
import { readHistory, readPending, resetRevisionStoreForTests, writeHistory, writePending } from '../../web/src/lib/revisionStore.ts'

const sample: Revision<string> = { id: 'p', at: 10, baseFingerprint: 'abc', snapshot: '本地稿' }

afterEach(() => {
  resetRevisionStoreForTests()
  delete (globalThis as { localStorage?: unknown }).localStorage
})

test('没有 IndexedDB 时，版本列表留在这一次会话里', async () => {
  writeHistory('doc', [sample])
  await expect(readHistory<string>('doc')).resolves.toEqual([sample])
})

test('未保存稿同步进 localStorage，坏数据当成没有', () => {
  const values = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    },
  })
  writePending('doc', sample)
  expect(values.get('onebis-draft:doc')).toContain('本地稿')
  expect(readPending<string>('doc')?.snapshot).toBe('本地稿')
  values.set('onebis-draft:doc', '{')
  expect(readPending('doc')).toBeNull()
  writePending('doc', null)
  expect(values.has('onebis-draft:doc')).toBe(false)
})

test('恢复条写出时间和恢复、丢弃', () => {
  const revisions: RevisionUi = {
    offer: { at: 0, conflict: false, hunks: [{ at: 0, del: '旧', ins: '新' }] },
    history: [
      { id: 'v1', at: 0, kind: 'same', hunks: [] },
      {
        id: 'v2',
        at: 0,
        kind: 'diff',
        hunks: [{ at: 0, del: '如何构建支付链路？关键一步是扣款。', ins: '如何构建支付链路？关键一步是到账。' }],
      },
    ],
    open: true,
    selectedId: '',
    disabled: false,
    toggle: () => {},
    select: () => {},
    restoreOffer: () => {},
    discardOffer: () => {},
    restore: () => {},
  }
  const html = renderToStaticMarkup(
    createElement(LocaleProvider, null, createElement(RevisionPanel, { revisions, now: 60_000 })),
  )
  expect(html).toContain('1 分钟前')
  expect(html).toContain('查看差异')
  expect(html).toContain('恢复')
  expect(html).toContain('丢弃')
  expect(html).toContain('aria-expanded="false"')
  expect(html).toContain('与当前稿有 1 处差异')
  expect(html).not.toContain('与当前稿有 1 处差异。')
  expect(html).not.toContain('revision-version-detail')
})

test('版本记录只占一行，点击展开行内差异并标出改动词，收起后消失', () => {
  const base: Omit<RevisionUi, 'selectedId'> = {
    offer: null,
    history: [
      { id: 'v1', at: 0, kind: 'same', hunks: [] },
      {
        id: 'v2',
        at: 0,
        kind: 'diff',
        hunks: [{ at: 0, del: '最关键的一步应该是扣款吧。', ins: '最关键的一步其实是到账。' }],
      },
    ],
    open: true,
    disabled: false,
    toggle: () => {},
    select: () => {},
    restoreOffer: () => {},
    discardOffer: () => {},
    restore: () => {},
  }
  const expandedHtml = renderToStaticMarkup(
    createElement(LocaleProvider, null, createElement(RevisionPanel, { revisions: { ...base, selectedId: 'v2' }, now: 60_000 })),
  )
  const items = expandedHtml.split('class="revision-version-item"').slice(1)
  expect(items).toHaveLength(2)
  expect(items[0]).toContain('此版本与当前稿件一致')
  expect(items[0]).toContain('disabled')
  expect(items[0]).not.toContain('revision-version-detail')

  expect(items[1]).toContain('aria-expanded="true"')
  expect(items[1]).toContain('revision-version-detail')
  expect(items[1]).toContain('当前稿')
  expect(items[1]).toContain('此版本')
  expect(items[1]).toContain('<mark class="revision-word-del">应该是扣款吧</mark>')
  expect(items[1]).toContain('<mark class="revision-word-ins">其实是到账</mark>')

  const collapsedHtml = renderToStaticMarkup(
    createElement(LocaleProvider, null, createElement(RevisionPanel, { revisions: { ...base, selectedId: '' }, now: 60_000 })),
  )
  expect(collapsedHtml).toContain('aria-expanded="false"')
  expect(collapsedHtml).not.toContain('revision-version-detail')
})

test('版式不同的版本行写短说明，完整说明只在展开后出现一次', () => {
  const base: Omit<RevisionUi, 'selectedId'> = {
    offer: null,
    history: [{ id: 'v1', at: 0, kind: 'structured', hunks: [] }],
    open: true,
    disabled: false,
    toggle: () => {},
    select: () => {},
    restoreOffer: () => {},
    discardOffer: () => {},
    restore: () => {},
  }
  const collapsed = renderToStaticMarkup(
    createElement(LocaleProvider, null, createElement(RevisionPanel, { revisions: { ...base, selectedId: '' }, now: 60_000 })),
  )
  expect(collapsed).toContain('只有版式或附加信息不同')
  expect(collapsed).not.toContain('可见文字完全一致')
  expect(collapsed).not.toContain('revision-hunk')

  const expanded = renderToStaticMarkup(
    createElement(LocaleProvider, null, createElement(RevisionPanel, { revisions: { ...base, selectedId: 'v1' }, now: 60_000 })),
  )
  expect(expanded).toContain('只有版式或附加信息不同')
  expect(expanded.match(/可见文字完全一致/g)).toHaveLength(1)
  expect(expanded).toContain('恢复后会采用该版本的完整结构。')
  expect(expanded).not.toContain('revision-hunk')
})
