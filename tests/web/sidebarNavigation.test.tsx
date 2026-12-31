// @vitest-environment happy-dom
import { act, fireEvent, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { Sidebar } from '../../web/src/components/Sidebar.tsx'
import { getPendingDeskNav, registerDeskRoute, setPendingDeskNav } from '../../web/src/lib/deskRouteTarget.ts'
import { renderWithProviders } from './helpers/render.tsx'
import { server } from './helpers/server.ts'

let animateDescriptor: PropertyDescriptor | undefined
let fetched = 0

beforeEach(() => {
  fetched = 0
  server.use(
    http.get('/api/settings', () => {
      fetched += 1
      return HttpResponse.json({ platformRail: null })
    }),
    http.get('/api/llm', () => {
      fetched += 1
      return HttpResponse.json({
        phase: 'unloaded',
        writingKind: null,
        endpoint: { source: 'plugin', baseUrl: '' },
      })
    }),
    http.get('/api/skills', () => {
      fetched += 1
      return HttpResponse.json({ skills: [], totalLines: 0, coveredLines: [] })
    }),
  )
  if (typeof ResizeObserver === 'undefined') {
    vi.stubGlobal(
      'ResizeObserver',
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    )
  }
  animateDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'animate')
  Object.defineProperty(HTMLElement.prototype, 'animate', {
    configurable: true,
    value: vi.fn().mockReturnValue({ cancel() {}, finished: Promise.resolve() } as unknown as Animation),
  })
})

afterEach(() => {
  if (animateDescriptor) Object.defineProperty(HTMLElement.prototype, 'animate', animateDescriptor)
  else delete (HTMLElement.prototype as { animate?: unknown }).animate
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

async function renderSidebar() {
  const view = renderWithProviders(
    <Sidebar collapsed={false} canToggle={false} queue={null} onToggle={() => {}} onShortcuts={() => {}} />,
    { route: '/' },
  )
  await waitFor(() => expect(fetched).toBe(3))
  return view
}

test('悬停或聚焦平台入口 60ms 后预取目标页，移出或失焦则取消', async () => {
  const calls: string[] = []
  registerDeskRoute('/zhihu', async (href) => {
    calls.push(href)
    return '/zhihu/articles/01'
  })
  await renderSidebar()
  vi.useFakeTimers()
  const link = document.querySelector<HTMLAnchorElement>('.desk-sidebar a[href="/zhihu"]')!
  fireEvent.pointerEnter(link, { pointerType: 'mouse' })
  act(() => vi.advanceTimersByTime(59))
  expect(calls).toEqual([])
  act(() => vi.advanceTimersByTime(1))
  expect(calls).toEqual(['/zhihu'])

  fireEvent.pointerLeave(link)
  fireEvent.pointerEnter(link, { pointerType: 'mouse' })
  act(() => vi.advanceTimersByTime(20))
  fireEvent.pointerLeave(link)
  act(() => vi.advanceTimersByTime(80))
  expect(calls).toEqual(['/zhihu'])

  fireEvent.focus(link)
  act(() => vi.advanceTimersByTime(59))
  fireEvent.blur(link)
  act(() => vi.advanceTimersByTime(2))
  expect(calls).toEqual(['/zhihu'])
})

test('点下平台后选中底先停在目标行，导航落地或超时后收回', async () => {
  const { unmount } = await renderSidebar()
  vi.useFakeTimers()
  const zhihu = document.querySelector<HTMLAnchorElement>('.desk-sidebar a[href="/zhihu"]')!
  Object.defineProperty(zhihu, 'offsetTop', { configurable: true, value: 123 })
  Object.defineProperty(zhihu, 'offsetHeight', { configurable: true, value: 34 })
  act(() => setPendingDeskNav('/zhihu'))
  const pill = document.querySelector<HTMLElement>('.desk-rail-pill')!
  expect(pill.style.transform).toBe('translateY(123px)')
  expect(pill.style.height).toBe('34px')
  expect(HTMLElement.prototype.animate).toHaveBeenCalledTimes(1)
  act(() => vi.advanceTimersByTime(2000))
  expect(getPendingDeskNav()).toBe('')
  expect(pill.dataset.visible).toBe('false')
  unmount()
})
