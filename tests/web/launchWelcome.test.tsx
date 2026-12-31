import { createElement } from 'react'
import { fireEvent, render } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, describe, expect, test, vi } from 'vitest'
import { LaunchWelcome, launchTotalMs, launchWelcomeEnabled } from '../../web/src/components/LaunchWelcome.tsx'

const styles = path.resolve(import.meta.dirname, '../../web/src/styles')
const theme = readFileSync(path.join(styles, 'theme.css'), 'utf8')
const components = readFileSync(path.join(styles, 'components.css'), 'utf8')
const launchCss = components.slice(components.indexOf('/* ===== 启动欢迎层 ====='))
const tokenMs = (name: string) => Number(theme.match(new RegExp(`${name}:\\s*(\\d+)ms;`))?.[1])

function animationEnd(element: Element, animationName: string) {
  const event = new Event('animationend', { bubbles: true })
  Object.defineProperty(event, 'animationName', { value: animationName })
  fireEvent(element, event)
}

function pressKey(key: string) {
  document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }))
}

afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  document.documentElement.removeAttribute('style')
})

describe('LaunchWelcome', () => {
  test('字标逐字排出 onebis，后半 bis 用强调色', () => {
    const { container } = render(createElement(LaunchWelcome, { onDone: () => {} }))
    const welcome = container.querySelector('.launch-welcome')!
    expect(welcome.getAttribute('aria-hidden')).toBe('true')
    expect(container.querySelectorAll('.launch-curtain')).toHaveLength(2)
    expect(container.querySelector('.launch-spine')).toBeTruthy()
    const letters = [...container.querySelectorAll('.launch-letter')]
    expect(letters.map((letter) => letter.textContent).join('')).toBe('onebis')
    expect(letters.filter((letter) => letter.classList.contains('is-accent')).map((letter) => letter.textContent).join('')).toBe(
      'bis',
    )
  })

  test('总时长不超过一秒，且每段动画都读主题令牌而不是裸毫秒', () => {
    const total = tokenMs('--delay-launch-curtain') + tokenMs('--duration-launch-curtain')
    expect(total).toBeLessThanOrEqual(1000)
    const animated = [...launchCss.matchAll(/animation:\s*([^;]+);/g)]
      .map((match) => match[1].trim())
      .filter((value) => value !== 'none')
    expect(animated).toHaveLength(4)
    for (const value of animated) {
      expect(value, value).toMatch(/var\(--(duration|delay)-/)
      expect(value, value).not.toMatch(/\d+m?s\b/)
    }
    expect(launchCss).toContain(
      'animation: launch-curtain var(--duration-launch-curtain) var(--ease-effect) var(--delay-launch-curtain) both;',
    )
  })

  test('脚本兜底计时读同一组主题令牌，无样式时退回与主题同档的默认值', () => {
    expect(launchTotalMs()).toBe(tokenMs('--delay-launch-curtain') + tokenMs('--duration-launch-curtain'))
    document.documentElement.style.setProperty('--delay-launch-curtain', '200ms')
    document.documentElement.style.setProperty('--duration-launch-curtain', '500ms')
    expect(launchTotalMs()).toBe(700)
  })

  test('双幕滑开结束才收尾，其它动画结束不提前收尾', () => {
    const onDone = vi.fn()
    const { container } = render(createElement(LaunchWelcome, { onDone }))
    animationEnd(container.querySelector('.launch-letter')!, 'launch-letter')
    animationEnd(container.querySelector('.launch-spine')!, 'launch-spine')
    expect(onDone).not.toHaveBeenCalled()
    animationEnd(container.querySelectorAll('.launch-curtain')[1]!, 'launch-curtain')
    animationEnd(container.querySelectorAll('.launch-curtain')[0]!, 'launch-curtain')
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  test('点击或按键可提前收尾，跳过键不穿透给界面其他按键监听，且只收尾一次', () => {
    const onPointerDown = vi.fn()
    const first = render(createElement(LaunchWelcome, { onDone: onPointerDown }))
    fireEvent.pointerDown(first.container.querySelector('.launch-welcome')!)
    fireEvent.pointerDown(first.container.querySelector('.launch-welcome')!)
    expect(onPointerDown).toHaveBeenCalledTimes(1)
    first.unmount()

    const onKeyDown = vi.fn()
    const leaked = vi.fn()
    const second = render(createElement(LaunchWelcome, { onDone: onKeyDown }))
    window.addEventListener('keydown', leaked)
    pressKey('?')
    pressKey('Enter')
    expect(onKeyDown).toHaveBeenCalledTimes(1)
    expect(leaked).not.toHaveBeenCalled()
    window.removeEventListener('keydown', leaked)
    second.unmount()
    pressKey('Escape')
    expect(onKeyDown).toHaveBeenCalledTimes(1)
  })

  test('动画事件缺失时按令牌总时长加余量兜底收尾', () => {
    vi.useFakeTimers()
    document.documentElement.style.setProperty('--delay-launch-curtain', '200ms')
    document.documentElement.style.setProperty('--duration-launch-curtain', '300ms')
    const onDone = vi.fn()
    render(createElement(LaunchWelcome, { onDone }))
    vi.advanceTimersByTime(699)
    expect(onDone).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(onDone).toHaveBeenCalledTimes(1)
  })

  test('减弱动态时不播放启动欢迎层', () => {
    const matchMedia = (matches: boolean) => vi.fn(() => ({ matches }) as MediaQueryList)
    vi.stubGlobal('matchMedia', matchMedia(false))
    expect(launchWelcomeEnabled()).toBe(true)
    vi.stubGlobal('matchMedia', matchMedia(true))
    expect(launchWelcomeEnabled()).toBe(false)
    vi.unstubAllGlobals()
  })
})