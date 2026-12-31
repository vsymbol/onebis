import { test, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { deskNavKind, interceptStudioNav, isModifiedClick, isOverlayBlur, withDocumentTransition } from '../../web/src/components/LeaveDirty.tsx'
import { getPendingDeskNav, pathOnly, setPendingDeskNav, subscribePendingDeskNav } from '../../web/src/lib/deskRouteTarget.ts'
import { queryClient } from '../../web/src/lib/query.ts'

const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
const leaveSrc = readFileSync(join(root, 'web/src/components/LeaveDirty.tsx'), 'utf8')

test('未保存的站内跳转要确认，当前页只拦住，外链和未改动放行', () => {
  expect(interceptStudioNav(true, '/xiaohongshu', '/wechat/articles/01')).toBe('confirm')
  expect(interceptStudioNav(true, '/wechat/articles/01', '/wechat/articles/01')).toBe('block')
  expect(interceptStudioNav(false, '/xiaohongshu', '/wechat/articles/01')).toBe('go')
  expect(interceptStudioNav(true, null, '/wechat/articles/01')).toBe('go')
  expect(
    isModifiedClick({ metaKey: true, ctrlKey: false, altKey: false, shiftKey: false })
  ).toBe(true)
  expect(
    isModifiedClick({ button: 0, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false })
  ).toBe(false)
})

test('没有打开的对话框时，失焦不当成叠层', () => {
  expect(isOverlayBlur()).toBe(false)
  expect(isOverlayBlur({ relatedTarget: null })).toBe(false)
})

test('焦点落到撤销重做或保存状态时，失焦不当成提交', () => {
  expect(leaveSrc).toMatch(/dialog, \[popover\], \.ship-history, \.ship-save-wrap, \.ship-save-detail/)
})

test('同一栏目换稿和跨栏目走不同的过渡', () => {
  expect(deskNavKind('/wechat/articles/a', '/wechat/articles/b')).toBe('article')
  expect(deskNavKind('/xiaohongshu/notes/a?stage=draft', '/xiaohongshu/notes/b?stage=draft')).toBe('article')
  expect(deskNavKind('/douyin/films/a', '/douyin/films/b')).toBe('article')
  expect(deskNavKind('/wechat/articles/a', '/xiaohongshu/notes/b')).toBe('section')
  expect(deskNavKind('/wechat/articles/a', '/wechat/account')).toBe('section')
  expect(deskNavKind('/wechat/articles/a?stage=draft', '/wechat/articles/a?stage=review')).toBe('section')
  expect(pathOnly('/zhihu/articles/a?stage=draft#body')).toBe('/zhihu/articles/a')
})

test('减少动效或没有视图过渡时直接更新', () => {
  const prevDocument = globalThis.document
  const prevWindow = globalThis.window
  let started = 0
  globalThis.document = {
    startViewTransition() {
      started += 1
    },
  } as unknown as Document
  globalThis.window = {
    matchMedia: () => ({ matches: true }),
  } as unknown as Window & typeof globalThis
  let ran = 0
  withDocumentTransition(() => {
    ran += 1
  })
  expect(ran).toBe(1)
  expect(started).toBe(0)

  globalThis.document = {} as unknown as Document
  withDocumentTransition(() => {
    ran += 1
  })
  expect(ran).toBe(2)
  expect(started).toBe(0)
  globalThis.document = prevDocument
  globalThis.window = prevWindow
})

test('可以过渡时在快照回调里同步提交，并把页面级具名交给最新一次过渡', async () => {
  const prevDocument = globalThis.document
  const prevWindow = globalThis.window
  const dataset: Record<string, string | undefined> = {}
  const finishes: Array<() => void> = []
  let started = 0
  globalThis.document = {
    documentElement: { dataset },
    startViewTransition(update: () => void) {
      started += 1
      update()
      return {
        finished: new Promise<void>((resolve) => {
          finishes.push(resolve)
        }),
      }
    },
  } as unknown as Document
  globalThis.window = {
    matchMedia: () => ({ matches: false }),
  } as unknown as Window & typeof globalThis
  let ran = 0
  withDocumentTransition(() => {
    ran += 1
  }, 'section')
  expect(started).toBe(1)
  expect(ran).toBe(1)
  expect(dataset.nav).toBe('section')

  withDocumentTransition(() => {}, 'article')
  expect(dataset.nav).toBe('article')
  finishes[0]!()
  await Promise.resolve()
  expect(dataset.nav).toBe('article')
  finishes[1]!()
  await Promise.resolve()
  expect(dataset.nav).toBeUndefined()
  globalThis.document = prevDocument
  globalThis.window = prevWindow
})

test('视图过渡启动失败时直接落定并清理过渡状态', () => {
  const prevDocument = globalThis.document
  const prevWindow = globalThis.window
  const dataset: Record<string, string | undefined> = {}
  globalThis.document = {
    documentElement: { dataset },
    startViewTransition() {
      throw new Error('unsupported')
    },
  } as unknown as Document
  globalThis.window = {
    matchMedia: () => ({ matches: false }),
  } as unknown as Window & typeof globalThis
  let ran = 0
  withDocumentTransition(() => {
    ran += 1
  }, 'section')
  expect(ran).toBe(1)
  expect(dataset.nav).toBeUndefined()
  globalThis.document = prevDocument
  globalThis.window = prevWindow
})

test('导航一开始就设置待落地平台，重复设置不重复通知', () => {
  let calls = 0
  const unsubscribe = subscribePendingDeskNav(() => {
    calls += 1
  })
  setPendingDeskNav('/zhihu')
  expect(getPendingDeskNav()).toBe('/zhihu')
  setPendingDeskNav('/zhihu')
  expect(calls).toBe(1)
  setPendingDeskNav(null)
  expect(getPendingDeskNav()).toBe('')
  expect(calls).toBe(2)
  unsubscribe()
})

test('平台切换复用 30 秒查询缓存，稿件页不再按地址整页失效', () => {
  expect(queryClient.getDefaultOptions().queries?.staleTime).toBe(30_000)
  const shell = readFileSync(join(root, 'web/src/components/DeskShell.tsx'), 'utf8')
  expect(shell).not.toContain('invalidateQueries')
})
