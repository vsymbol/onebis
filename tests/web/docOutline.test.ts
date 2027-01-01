// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { act, fireEvent, renderHook } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import type { RefObject } from 'react'
import { scrollTargetToStart, scrollToAnchor } from '../../web/src/lib/anchorScroll.ts'
import { focusEdit } from '../../web/src/editor/previewSync.ts'
import { useDocOutlineSpy } from '../../web/src/desk/useDocOutline.ts'

const rootDir = dirname(fileURLToPath(import.meta.url))
const web = (file: string) => readFileSync(join(rootDir, '../../web/src', file), 'utf8')

const ROOT_TOP = 52
const VIEW_HEIGHT = 848
const SCROLL_HEIGHT = 1976
const MAX_SCROLL = SCROLL_HEIGHT - VIEW_HEIGHT
const OFFSETS: Record<string, number> = {
  'field.cut': 0,
  'field.meta.title': 450,
  'field.meta.caption': 568,
  'field.meta.cover': 666,
  'field.meta.topics': 950,
  'field.meta.location': 1304,
  'field.ship': 1382,
}
const SECTIONS = Object.keys(OFFSETS).map((anchor, index) => ({ anchor, title: `第 ${index + 1} 节` }))

function box(top: number, height: number): DOMRect {
  return { top, bottom: top + height, left: 0, right: 0, width: 0, height, x: 0, y: top, toJSON: () => ({}) } as DOMRect
}

function makeScroller(offsets: Record<string, number> = OFFSETS) {
  document.body.innerHTML = ''
  const root = document.createElement('div')
  root.className = 'ship-scroll'
  Object.defineProperty(root, 'clientHeight', { get: () => VIEW_HEIGHT, configurable: true })
  Object.defineProperty(root, 'scrollHeight', { get: () => SCROLL_HEIGHT, configurable: true })
  root.getBoundingClientRect = () => box(ROOT_TOP, VIEW_HEIGHT)
  root.scrollTo = ((options: ScrollToOptions | number) => {
    const top = typeof options === 'number' ? options : options.top ?? 0
    root.scrollTop = Math.min(MAX_SCROLL, Math.max(0, Math.round(top)))
  }) as typeof root.scrollTo
  for (const [anchor, offset] of Object.entries(offsets)) {
    const card = document.createElement('section')
    card.className = 'body-card'
    card.getBoundingClientRect = () => box(ROOT_TOP + offset - root.scrollTop, 100)
    const hit = document.createElement('div')
    hit.dataset.edit = anchor
    hit.getBoundingClientRect = () => box(ROOT_TOP + offset - root.scrollTop, 100)
    card.append(hit)
    root.append(card)
  }
  document.body.append(root)
  return root
}

async function settleScroll(root: HTMLElement, top: number) {
  await act(async () => {
    root.scrollTop = top
    fireEvent.scroll(root)
    await new Promise((resolve) => setTimeout(resolve, 30))
  })
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.restoreAllMocks()
})

test('点击目录末段后锁定高亮，手动滚动再交还给 25% 判定线与贴底末节规则', async () => {
  const root = makeScroller()
  const scrollRef: RefObject<HTMLElement | null> = { current: root }
  const onChange = vi.fn()
  const { result, unmount } = renderHook(() => useDocOutlineSpy({ sections: SECTIONS, scrollRef, onChange }))
  onChange.mockClear()

  act(() => result.current('field.meta.location'))
  expect(onChange).toHaveBeenLastCalledWith('field.meta.location')
  expect(root.scrollTop).toBe(MAX_SCROLL)

  // 滚动已贴底，位置字段仍在 25% 判定线之上；锁定期内不能被「贴底认末节」改判成发布记录。
  await settleScroll(root, MAX_SCROLL)
  expect(onChange).toHaveBeenLastCalledWith('field.meta.location')
  expect(onChange).toHaveBeenCalledTimes(1)

  act(() => result.current('field.ship'))
  await settleScroll(root, MAX_SCROLL)
  expect(onChange).toHaveBeenLastCalledWith('field.ship')
  expect(onChange).toHaveBeenCalledTimes(2)

  fireEvent.wheel(root)
  await settleScroll(root, 0)
  expect(onChange).toHaveBeenLastCalledWith('field.cut')

  // 用户自己滚到底时仍认最后一节。
  await settleScroll(root, MAX_SCROLL)
  expect(onChange).toHaveBeenLastCalledWith('field.ship')
  unmount()
})

test('聚焦字段锁定高亮，直到用户主动滚动才交还滚动监听', async () => {
  const root = makeScroller()
  const scrollRef: RefObject<HTMLElement | null> = { current: root }
  const onChange = vi.fn()
  const { rerender, unmount } = renderHook(
    ({ focus }) => useDocOutlineSpy({ sections: SECTIONS, scrollRef, focus, onChange }),
    { initialProps: { focus: '' } },
  )
  onChange.mockClear()

  rerender({ focus: 'field.meta.topics' })
  expect(onChange).toHaveBeenLastCalledWith('field.meta.topics')
  await settleScroll(root, MAX_SCROLL)
  expect(onChange).toHaveBeenLastCalledWith('field.meta.topics')
  expect(onChange).toHaveBeenCalledTimes(1)

  fireEvent.pointerDown(root)
  await settleScroll(root, 600)
  expect(onChange).toHaveBeenLastCalledWith('field.meta.cover')
  unmount()
})

test('scrollToAnchor 把卡片顶到容器上沿并遵守 scroll-padding，找不到锚点时不滚动', () => {
  const root = document.createElement('div')
  const card = document.createElement('section')
  card.className = 'body-card'
  const hit = document.createElement('div')
  hit.dataset.edit = 'field.meta.location'
  card.append(hit)
  root.append(card)
  root.scrollTop = 100
  root.getBoundingClientRect = () => box(50, 850)
  card.getBoundingClientRect = () => box(350, 120)
  hit.getBoundingClientRect = () => box(380, 30)
  const scrollTo = vi.fn()
  root.scrollTo = scrollTo as unknown as typeof root.scrollTo
  const computed = window.getComputedStyle
  window.getComputedStyle = (() => ({ scrollPaddingTop: '16px' }) as CSSStyleDeclaration) as typeof window.getComputedStyle
  try {
    expect(scrollToAnchor(root, 'field.meta.location', 'auto')).toBe(true)
    expect(scrollTo).toHaveBeenCalledWith({ top: 100 + 350 - 50 - 16, behavior: 'auto' })
    scrollTo.mockClear()
    expect(scrollToAnchor(root, 'field.missing')).toBe(false)
    expect(scrollTo).not.toHaveBeenCalled()
  } finally {
    window.getComputedStyle = computed
  }

  const plain = document.createElement('div')
  const target = document.createElement('p')
  plain.scrollTop = 10
  plain.getBoundingClientRect = () => box(20, 200)
  target.getBoundingClientRect = () => box(80, 20)
  const direct = vi.fn()
  plain.scrollTo = direct as unknown as typeof plain.scrollTo
  scrollTargetToStart(plain, target, 'smooth')
  expect(direct).toHaveBeenCalledWith({ top: 10 + 80 - 20, behavior: 'smooth' })
})

test('聚焦发布信息分组内的字段行时高亮归到分组，精确锚点优先', () => {
  const offsets = { 'head.title': 0, 'field.meta.summary': 300, 'field.meta': 600, 'field.ship': 1000 }
  const root = makeScroller(offsets)
  const sections = Object.keys(offsets).map((anchor, index) => ({ anchor, title: `第 ${index + 1} 节` }))
  const scrollRef: RefObject<HTMLElement | null> = { current: root }
  const onChange = vi.fn()
  const { rerender, unmount } = renderHook(
    ({ focus }) => useDocOutlineSpy({ sections, scrollRef, focus, onChange }),
    { initialProps: { focus: '' } },
  )
  onChange.mockClear()

  rerender({ focus: 'field.meta.tags' })
  expect(onChange).toHaveBeenLastCalledWith('field.meta')
  rerender({ focus: 'field.meta.summary' })
  expect(onChange).toHaveBeenLastCalledWith('field.meta.summary')
  unmount()
})

test('滚动与聚焦跳转把发布信息白卡内的字段行归到整张白卡', () => {
  const root = document.createElement('div')
  root.className = 'ship-scroll'
  root.scrollTop = 20
  root.getBoundingClientRect = () => box(40, 800)
  const card = document.createElement('section')
  card.className = 'publish-info'
  card.getBoundingClientRect = () => box(300, 220)
  const row = document.createElement('div')
  row.dataset.edit = 'field.meta.tags'
  row.getBoundingClientRect = () => box(360, 32)
  const input = document.createElement('input')
  input.getBoundingClientRect = () => box(360, 32)
  row.append(input)
  card.append(row)
  root.append(card)
  document.body.append(root)
  const scrollTo = vi.fn()
  root.scrollTo = scrollTo as unknown as typeof root.scrollTo
  const computed = window.getComputedStyle
  window.getComputedStyle = (() => ({ scrollPaddingTop: '16px' }) as CSSStyleDeclaration) as typeof window.getComputedStyle
  try {
    expect(scrollToAnchor(root, 'field.meta.tags', 'auto')).toBe(true)
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 20 + 300 - 40 - 16, behavior: 'auto' })
    scrollTo.mockClear()
    focusEdit(root, 'field.meta.tags')
    expect(document.activeElement).toBe(input)
    expect(scrollTo).toHaveBeenLastCalledWith({ top: 20 + 300 - 40 - 16, behavior: 'auto' })
  } finally {
    window.getComputedStyle = computed
  }
})

test('正文栏的裁切容器使用 clip，顶部锚点跳转统一走容器级滚动', () => {
  const css = readFileSync(join(rootDir, '../../web/src/styles/components.css'), 'utf8')
  expect(css).toMatch(/\.ship-scroll \{[^}]*scroll-padding-top: --spacing\(4\);/)
  expect(css).toMatch(/\.pane-doc-ship \{[^}]*overflow: clip;/)
  expect(css).toMatch(/& \.ship-column \{[^}]*overflow: clip;/)
  for (const file of ['desk/useDocOutline.ts', 'editor/DocLayout.tsx']) {
    expect(web(file), file).not.toMatch(/scrollIntoView/)
  }
  const outbox = web('pages/OutboxDesk.tsx')
  expect(outbox).toMatch(/scrollTargetToStart\(scroller, target\)/)
  expect(outbox).not.toMatch(/getBoundingClientRect\(\)\.top - scroller\.getBoundingClientRect\(\)\.top - 16/)
  expect(web('desk/useDocOutline.ts')).toMatch(/from '\.\.\/lib\/anchorScroll\.ts'/)
  expect(web('editor/previewSync.ts')).toMatch(/scrollTargetToStart\(scroller, target, 'auto'\)/)
})
