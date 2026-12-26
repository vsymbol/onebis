// @vitest-environment happy-dom
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { act, renderHook } from '@testing-library/react'
import { expect, test } from 'vitest'
import { copyEn } from '../../web/src/lib/copy/en.ts'
import { copyZh } from '../../web/src/lib/copy/zh.ts'

const root = dirname(fileURLToPath(import.meta.url))
const webSrc = join(root, '../../web/src')
const read = (rel: string) => readFileSync(join(webSrc, rel), 'utf8')

test('专注状态共享：切换时通知订阅者，退出后恢复', async () => {
  const { focusMode, setFocusMode, toggleFocusMode, useFocusMode } = await import('../../web/src/lib/focusMode.ts')
  setFocusMode(false)
  const { result } = renderHook(() => useFocusMode())
  expect(result.current).toBe(false)
  act(() => toggleFocusMode())
  expect(result.current).toBe(true)
  expect(focusMode()).toBe(true)
  act(() => setFocusMode(false))
  expect(result.current).toBe(false)
})

test('专注模式只做静态虚化两侧：没有浮层、打字机滚动和偏好开关', () => {
  const shell = read('components/DeskShell.tsx')
  expect(shell).toContain('toggleFocusMode()')
  expect(shell).toContain('setFocusMode(false)')
  expect(shell).not.toContain('lastEsc')
  expect(shell).not.toContain('focus-bar')
  expect(shell).not.toContain('data-focus-current')
  expect(shell).not.toContain('typewriter')
  expect(shell).not.toContain('centerCard')
  expect(shell).not.toContain('focusPrefs')

  const docHeader = read('desk/DocHeader.tsx')
  expect(docHeader).toContain('useFocusMode()')
  expect(docHeader).toContain('aria-pressed={focusActive}')
  expect(docHeader).toContain('aria-label={focusActive ? copy.focus.exit : copy.focus.enter}')
  expect(docHeader).toContain("aria-keyshortcuts={focusActive ? 'Escape' : undefined}")
  // 专注态在顶栏按钮里直接显示退出文案和 Esc 键帽，不另加浮层。
  expect(docHeader).toContain('focus-exit-btn')
  expect(docHeader).toContain('focus-exit-label')
  expect(docHeader).toContain('<Kbd>Esc</Kbd>')
  expect(docHeader).toContain('data-tool={tool.key}')
  expect(docHeader).not.toContain('ship-head-focus-hint')

  const palette = read('components/CommandPalette.tsx')
  expect(palette).toContain('useFocusMode()')

  const settings = read('pages/Settings.tsx')
  expect(settings).not.toContain('focusPref')
  expect(settings).not.toContain('focusDim')
  expect(settings).not.toContain('focusTypewriter')
  expect(existsSync(join(webSrc, 'lib/focusPrefs.ts'))).toBe(false)

  const keymap = read('lib/keymap.ts')
  expect(keymap).toContain("id: 'focus', keys: '⌘K Z'")
  expect(keymap).toContain("id: 'exitFocus', keys: 'Esc'")
  expect(Object.keys(copyZh.focus).sort()).toEqual(['enter', 'exit'])
  expect(copyZh.focus.enter).toBe('进入专注模式')
  expect(copyZh.focus.exit).toBe('退出专注模式')
  expect(Object.keys(copyEn.focus).sort()).toEqual(['enter', 'exit'])
  expect('focusDim' in copyZh.settings.appearance).toBe(false)
  expect('focusTypewriter' in copyEn.settings.appearance).toBe(false)

  const theme = read('styles/theme.css')
  expect(theme).not.toContain('--focus-list-width')
  expect(theme).not.toContain('--focus-list-grip')

  const css = read('styles/components.css')
  // 三栏布局原样保留，只静态虚化左右两侧（侧栏、稿件列表、预览）。
  expect(css).toContain('.desk.is-focus .desk-sidebar,')
  expect(css).toContain('.desk.is-focus .pane-list,')
  expect(css).toContain('.desk.is-focus .pane-preview {')
  expect(css).toContain('opacity: 0.14')
  expect(css).toContain('filter: var(--blur-dim)')
  expect(css).toContain('pointer-events: none')
  // 顶栏退出按钮的静态 Esc 提示，窄容器下逐级收拢而不影响中栏。
  expect(css).toContain('.focus-exit-btn {')
  expect(css).toContain('@container ship-head (width < theme(--container-compact))')
  // 顶栏次要控件只降颜色/透明度，不改布局；退出、保存状态、缺项提示保持原对比度。
  expect(css).toContain('.desk.is-focus .ship-head-stage,')
  expect(css).toContain('.desk.is-focus .ship-head-primary {')
  expect(css).toContain('opacity: 0.62')
  expect(css).toContain('.desk.is-focus .ship-statusbar')
  expect(css).not.toContain('.desk.is-focus .ship-head-actions .manuscript-status')
  expect(css).toContain("data-tool='versions'")
  expect(css).toContain("aria-controls='desk-preview'")
  expect(css).toContain('.desk.is-focus .ship-head-more .icon-btn')
  expect(css).toContain('color: var(--color-muted)')
  expect(css).not.toMatch(/\.desk\.is-focus \.ship-head[^{}]*\{[^}]*filter:/)
  // 靠中栏一侧更重、向窗外侧渐轻的蒙版渐变：左侧向右渐隐、右侧向左渐隐。
  expect(css).toMatch(/\.desk\.is-focus \.pane-list \{[^}]*linear-gradient\(\s*to right/)
  expect(css).toMatch(/\.desk\.is-focus \.pane-preview \{[^}]*linear-gradient\(\s*to left/)
  expect(css).toContain('var(--color-ink) 32%, transparent')
  // 中栏不缩放、不位移、不加阴影或动画，也不淡化正文卡片。
  expect(css).not.toContain('.desk.is-focus .pane-doc-ship')
  expect(css).not.toContain('scale: 1.008')
  expect(css).not.toMatch(/\.desk\.is-focus[^{}]*\.body-card/)
  // 浮层、打字机滚动与相关动画都已移除。
  expect(css).not.toContain('.focus-bar')
  expect(css).not.toContain('.is-typewriter')
  expect(css).not.toContain('data-focus-current')
  expect(css).not.toContain('@keyframes focus-bar-in')
  expect(css).not.toContain('--focus-list-width')
})
