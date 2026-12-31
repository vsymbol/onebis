import { afterEach, expect, test, vi } from 'vitest'
import { bindScrollActivity, SCROLL_IDLE_MS } from '../../web/src/lib/scrollActivity.ts'

afterEach(() => {
  vi.useRealTimers()
  document.body.innerHTML = ''
})

test('滚动容器只在滚动时带 data-scrolling，停手后自动收回', () => {
  vi.useFakeTimers()
  const stop = bindScrollActivity()
  const scroller = document.createElement('div')
  document.body.append(scroller)
  expect(scroller.hasAttribute('data-scrolling')).toBe(false)

  scroller.dispatchEvent(new Event('scroll'))
  expect(scroller.getAttribute('data-scrolling')).toBe('true')

  vi.advanceTimersByTime(SCROLL_IDLE_MS - 1)
  scroller.dispatchEvent(new Event('scroll'))
  vi.advanceTimersByTime(SCROLL_IDLE_MS - 1)
  expect(scroller.getAttribute('data-scrolling')).toBe('true')

  vi.advanceTimersByTime(1)
  expect(scroller.hasAttribute('data-scrolling')).toBe(false)
  stop()
})

test('解绑时清掉仍在计时的滚动标记', () => {
  vi.useFakeTimers()
  const stop = bindScrollActivity()
  const scroller = document.createElement('div')
  document.body.append(scroller)
  scroller.dispatchEvent(new Event('scroll'))
  expect(scroller.getAttribute('data-scrolling')).toBe('true')
  stop()
  expect(scroller.hasAttribute('data-scrolling')).toBe(false)
})