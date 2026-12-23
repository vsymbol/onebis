// @vitest-environment happy-dom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { createElement } from 'react'
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest'
import type { Readiness } from '../../src/core/exportGate.ts'
import { CopyButton } from '../../web/src/components/CopyButton.tsx'
import { ZoomImg } from '../../web/src/components/ImageLightbox.tsx'
import { LlmFieldWrite } from '../../web/src/components/LlmFieldWrite.tsx'
import { ReadinessPanel } from '../../web/src/editor/ReadinessPanel.tsx'
import { LocaleProvider } from '../../web/src/lib/locale.tsx'
import { cssEasing, cssTimeMs } from '../../web/src/lib/motion.ts'

function wrap(node: ReturnType<typeof createElement>) {
  return createElement(LocaleProvider, null, node)
}

function stubMatchMedia(reduced: boolean) {
  const original = window.matchMedia
  window.matchMedia = ((query: string) => ({
    matches: query.includes('prefers-reduced-motion') ? reduced : false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia
  return () => {
    window.matchMedia = original
  }
}

beforeEach(() => {
  localStorage.setItem('studio-locale', 'zh')
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('motion tokens', () => {
  test('脚本从主题变量读时长与曲线，缺失时退回安全默认', () => {
    document.documentElement.style.setProperty('--duration-toast', '900ms')
    document.documentElement.style.setProperty('--ease-exp-fast', 'cubic-bezier(0.1, 0.2, 0.3, 0.4)')
    expect(cssTimeMs('--duration-toast', 1800)).toBe(900)
    expect(cssTimeMs('--duration-missing', 2400)).toBe(2400)
    expect(cssEasing('--ease-exp-fast', 'linear')).toBe('cubic-bezier(0.1, 0.2, 0.3, 0.4)')
    expect(cssEasing('--ease-missing', 'linear')).toBe('linear')
    document.documentElement.style.removeProperty('--duration-toast')
    document.documentElement.style.removeProperty('--ease-exp-fast')
  })
})

describe('ReadinessPanel 缺口清零（C 方案）', () => {
  const ready = (gaps: number): Readiness => ({
    ok: gaps === 0,
    exportReady: gaps === 0,
    items: [
      { id: 'title', done: true },
      { id: 'body', done: gaps === 0 },
      { id: 'cover', done: true },
    ],
  })

  function stubRects() {
    const original = HTMLElement.prototype.getBoundingClientRect
    HTMLElement.prototype.getBoundingClientRect = function () {
      return { x: 100, y: 20, left: 100, top: 20, right: 180, bottom: 50, width: 80, height: 30, toJSON: () => ({}) } as DOMRect
    }
    return () => {
      HTMLElement.prototype.getBoundingClientRect = original
    }
  }

  test('清零后出现「已齐 · 可导出」，挂载一次庆祝（12 纸屑 + 光环 + 画布），2.4s 后 150ms 淡出再卸载', () => {
    vi.useFakeTimers()
    const restoreRect = stubRects()
    const restoreMM = stubMatchMedia(false)
    const { rerender, container } = render(wrap(createElement(ReadinessPanel, { readiness: ready(1), lineLabel: '公众号' })))
    const trigger = container.querySelector('.check-trigger')!
    expect(trigger.className).not.toContain('is-allclear')
    expect(trigger.textContent).toContain('缺少 1 项')
    expect(container.querySelector('.check-trigger .status-picker-caret')).toBeNull()

    act(() => {
      rerender(wrap(createElement(ReadinessPanel, { readiness: ready(0), lineLabel: '公众号' })))
    })
    expect(container.querySelector('.check-trigger')!.className).toContain('is-allclear')
    expect(container.querySelector('.check-trigger')!.className).toContain('is-popping')
    expect(container.querySelector('.check-trigger')!.textContent).toContain('已齐 · 可导出')
    expect(container.querySelector('.check-trigger .status-picker-caret')).not.toBeNull()
    expect(document.querySelectorAll('.celebration-flake')).toHaveLength(12)
    expect(document.querySelectorAll('.celebration-ring')).toHaveLength(1)
    expect(document.querySelectorAll('canvas.celebration-rain')).toHaveLength(1)

    act(() => {
      vi.advanceTimersByTime(1800)
    })
    expect(document.querySelector('.celebration')).toBeNull()
    expect(container.querySelector('.check-trigger')!.className).not.toContain('is-leaving')
    act(() => {
      vi.advanceTimersByTime(600)
    })
    expect(container.querySelector('.check-trigger')!.className).toContain('is-leaving')
    act(() => {
      vi.advanceTimersByTime(149)
    })
    expect(container.querySelector('.check-trigger')).not.toBeNull()
    act(() => {
      vi.advanceTimersByTime(1)
    })
    expect(container.querySelector('.check-trigger')).toBeNull()
    restoreRect()
    restoreMM()
  })

  test('首帧就已齐全：不渲染按钮，也不播庆祝', () => {
    stubRects()
    const restoreMM = stubMatchMedia(false)
    const { container } = render(wrap(createElement(ReadinessPanel, { readiness: ready(0), lineLabel: '公众号' })))
    expect(container.querySelector('.check-trigger')).toBeNull()
    expect(document.querySelector('.celebration')).toBeNull()
    restoreMM()
  })

  test('清单开着时不淡出不卸载，关掉后再走 150ms 淡出退场；弹层完成勾用 published 绿', () => {
    vi.useFakeTimers()
    const restoreRect = stubRects()
    const restoreMM = stubMatchMedia(false)
    const { rerender, container } = render(wrap(createElement(ReadinessPanel, { readiness: ready(1), lineLabel: '公众号' })))
    act(() => {
      rerender(wrap(createElement(ReadinessPanel, { readiness: ready(0), lineLabel: '公众号' })))
    })
    act(() => {
      fireEvent.click(container.querySelector('.check-trigger')!)
    })
    const dialog = screen.getByRole('dialog')
    expect(dialog.querySelectorAll('.text-published').length).toBeGreaterThan(0)
    expect(dialog.querySelectorAll('.text-accent')).toHaveLength(0)
    act(() => {
      vi.advanceTimersByTime(2400)
    })
    expect(container.querySelector('.check-trigger')).not.toBeNull()
    expect(container.querySelector('.check-trigger')!.className).not.toContain('is-leaving')
    expect(screen.getByRole('dialog')).toBeTruthy()
    act(() => {
      fireEvent.click(container.querySelector('.check-trigger')!)
    })
    expect(container.querySelector('.check-trigger')!.className).toContain('is-leaving')
    act(() => {
      vi.advanceTimersByTime(150)
    })
    expect(container.querySelector('.check-trigger')).toBeNull()
    restoreRect()
    restoreMM()
  })

  test('庆祝途中变成无法解析：停掉粒子与计时，不把庆祝留在错误态上', () => {
    vi.useFakeTimers()
    const restoreRect = stubRects()
    const restoreMM = stubMatchMedia(false)
    const { rerender, container } = render(wrap(createElement(ReadinessPanel, { readiness: ready(1), lineLabel: '公众号' })))
    act(() => {
      rerender(wrap(createElement(ReadinessPanel, { readiness: ready(0), lineLabel: '公众号' })))
    })
    expect(document.querySelector('.celebration')).not.toBeNull()
    act(() => {
      rerender(wrap(createElement(ReadinessPanel, {
        readiness: { ok: false, exportReady: false, items: [], notice: { code: 'invalid-json' } },
        lineLabel: '公众号',
      })))
    })
    expect(document.querySelector('.celebration')).toBeNull()
    expect(container.querySelector('.check-trigger')!.textContent).toContain('无法读取这篇稿件')
    act(() => {
      vi.advanceTimersByTime(2400)
    })
    expect(container.querySelector('.check-trigger')).not.toBeNull()
    restoreRect()
    restoreMM()
  })

  test('减弱动态下只切静态 ✓ 与文案，不创建庆祝粒子也不加弹入类，2.4s 后直接卸载', () => {
    vi.useFakeTimers()
    const restoreMM = stubMatchMedia(true)
    const { rerender, container } = render(wrap(createElement(ReadinessPanel, { readiness: ready(1), lineLabel: '公众号' })))
    act(() => {
      rerender(wrap(createElement(ReadinessPanel, { readiness: ready(0), lineLabel: '公众号' })))
    })
    expect(container.querySelector('.check-trigger')!.className).toContain('is-allclear')
    expect(container.querySelector('.check-trigger')!.className).not.toContain('is-popping')
    expect(container.querySelector('.check-trigger')!.textContent).toContain('已齐 · 可导出')
    expect(document.querySelector('.celebration')).toBeNull()
    act(() => {
      vi.advanceTimersByTime(2400)
    })
    expect(container.querySelector('.check-trigger')).toBeNull()
    restoreMM()
  })
})

describe('主题径向揭示：过渡中连点排队到上一段结束后再播', () => {
  test('排队使用最新点击点，结束后清理变量；startViewTransition 抛错时直接应用', async () => {
    vi.resetModules()
    localStorage.clear()
    document.head.innerHTML = '<meta name="color-scheme" content="light dark">'
    const restoreMM = stubMatchMedia(false)
    const calls: Array<{ run: () => void; finish: () => void }> = []
    const original = (document as unknown as { startViewTransition?: unknown }).startViewTransition
    ;(document as unknown as { startViewTransition: unknown }).startViewTransition = (run: () => void) => {
      let finish: () => void = () => {}
      const finished = new Promise<void>((resolve) => {
        finish = () => {
          run()
          resolve()
        }
      })
      calls.push({ run, finish })
      return { finished, ready: Promise.resolve(), updateCallbackDone: Promise.resolve(), skipTransition: () => {} }
    }
    const mod = await import('../../web/src/lib/colorScheme.ts')
    const root = document.documentElement
    mod.setColorSchemePreference('dark', { x: 10, y: 20 })
    expect(calls).toHaveLength(1)
    expect(root.dataset.themeSwitch).toBe('true')
    expect(root.style.getPropertyValue('--theme-x')).toBe('10px')

    mod.setColorSchemePreference('light', { x: 300, y: 400 })
    expect(calls).toHaveLength(1)
    expect(localStorage.getItem('color-scheme')).toBe('light')

    await act(async () => {
      calls[0]!.finish()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(document.querySelector('meta[name="color-scheme"]')!.getAttribute('content')).toBe('dark')
    expect(calls).toHaveLength(2)
    expect(root.style.getPropertyValue('--theme-x')).toBe('300px')
    await act(async () => {
      calls[1]!.finish()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(document.querySelector('meta[name="color-scheme"]')!.getAttribute('content')).toBe('light')
    expect(root.dataset.themeSwitch).toBeUndefined()
    expect(root.style.getPropertyValue('--theme-x')).toBe('')

    ;(document as unknown as { startViewTransition: unknown }).startViewTransition = () => {
      throw new Error('view transition unavailable')
    }
    mod.setColorSchemePreference('dark', { x: 50, y: 60 })
    expect(document.querySelector('meta[name="color-scheme"]')!.getAttribute('content')).toBe('dark')
    expect(root.dataset.themeSwitch).toBeUndefined()
    ;(document as unknown as { startViewTransition?: unknown }).startViewTransition = original
    restoreMM()
  })
})

describe('CopyButton 工作相位与失败轻摇', () => {
  test('working 相位禁用并旋转，成功后回到普通状态，失败加 copy-shake', async () => {
    const restoreMM = stubMatchMedia(false)
    let resolveCopy: () => void = () => {}
    const { container, rerender } = render(
      wrap(createElement(CopyButton, { disabled: false, idle: '复制', onCopy: () => new Promise<void>((r) => (resolveCopy = r)) })),
    )
    const button = container.querySelector('button')!
    fireEvent.click(button)
    expect(button.disabled).toBe(true)
    expect(button.querySelector('svg.animate-spin')).not.toBeNull()
    await act(async () => {
      resolveCopy()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(button.disabled).toBe(false)
    expect(button.querySelector('svg.copy-check')).toBeNull()
    expect(button.textContent).toContain('复制')

    rerender(wrap(createElement(CopyButton, { disabled: false, idle: '复制', onCopy: () => Promise.reject(new Error('denied')) })))
    await act(async () => {
      fireEvent.click(container.querySelector('button')!)
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(container.querySelector('button')!.className).toContain('copy-shake')
    restoreMM()
  })

  test('减弱动态下复制失败不摇晃', async () => {
    const restoreMM = stubMatchMedia(true)
    const { container } = render(wrap(createElement(CopyButton, { disabled: false, idle: '复制', onCopy: () => Promise.reject(new Error('denied')) })))
    await act(async () => {
      fireEvent.click(container.querySelector('button')!)
      await Promise.resolve()
      await Promise.resolve()
      await Promise.resolve()
    })
    expect(container.querySelector('button')!.className).not.toContain('copy-shake')
    restoreMM()
  })
})

describe('ZoomImg 只在可缩放时挂手势', () => {
  test('没有缩放回调时不挂 zoomable，有回调时双击触发', () => {
    const onZoom = vi.fn()
    const { container, rerender } = render(createElement(ZoomImg, { src: '/a.png', alt: '示例' }))
    expect(container.querySelector('img')!.className).not.toContain('zoomable')
    rerender(createElement(ZoomImg, { src: '/a.png', alt: '示例', onZoom }))
    const img = container.querySelector('img')!
    expect(img.className).toContain('zoomable')
    fireEvent.doubleClick(img)
    expect(onZoom).toHaveBeenCalledTimes(1)
  })
})

describe('写稿浮层 .llm-write-pop（v1 未验证项的补充）', () => {
  test('点击写稿按钮后 Base UI Popover 渲染 llm-write-pop', async () => {
    const restoreMM = stubMatchMedia(false)
    if (typeof globalThis.ResizeObserver === 'undefined') {
      class RO {
        observe() {}
        unobserve() {}
        disconnect() {}
      }
      ;(globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = RO
    }
    render(
      wrap(
        createElement(LlmFieldWrite, {
          articleId: '03',
          stage: '起草',
          field: '段落',
          preferenceKey: 'body.paragraph',
          value: '旧句。',
          disabled: false,
          onAccept: () => {},
        }),
      ),
    )
    fireEvent.click(screen.getByRole('button', { name: /写稿/ }))
    await waitFor(() => {
      expect(document.querySelector('.llm-write-pop')).not.toBeNull()
    })
    restoreMM()
  })
})
