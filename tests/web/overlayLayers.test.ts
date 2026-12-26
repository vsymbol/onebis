import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { renderHook } from '@testing-library/react'
import { expect, test } from 'vitest'
import { isStudioModalOpen, useStudioModal } from '../../web/src/lib/modalOpen.ts'

const root = dirname(fileURLToPath(import.meta.url))
const src = join(root, '../../web/src')
const read = (file: string) => readFileSync(join(src, file), 'utf8')

function sourceFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) return sourceFiles(full)
    return /\.(ts|tsx)$/.test(entry.name) ? [full] : []
  })
}

test('body 级浮层只走 5 个语义令牌，层级顺序固定', () => {
  const theme = read('styles/theme.css')
  const values = ['overlay', 'modal', 'popover', 'toast', 'tooltip'].map((name) => {
    const match = theme.match(new RegExp(`--z-${name}:\\s*(\\d+);`))
    expect(match, `--z-${name}`).not.toBeNull()
    return Number(match![1])
  })
  expect(values).toEqual([30, 40, 50, 60, 70])
  for (let i = 1; i < values.length; i++) expect(values[i]).toBeGreaterThan(values[i - 1])
  expect(theme).not.toContain('--z-celebration')
})

test('层序显式：预览层排在 utilities 之后，保住平台原样', () => {
  const theme = read('styles/theme.css')
  expect(theme).toMatch(/^@layer theme, base, components, utilities, preview;$/m)
  expect(theme).toContain('@import "./preview-web-platforms.css" layer(preview);')
  expect(theme.indexOf('@layer theme, base, components, utilities, preview;')).toBeLessThan(
    theme.indexOf('@import "tailwindcss";'),
  )
})

test('层叠边界：应用根与预览各建上下文，窄屏抽屉与预览互斥', () => {
  const base = read('styles/base.css')
  const components = read('styles/components.css')
  expect(base).toMatch(/#root\s*\{[^}]*isolation:\s*isolate;/)
  expect(base).toMatch(/\.desk-scrim\s*\{[^}]*z-index:\s*var\(--z-overlay\);/)
  expect(components).toMatch(/\.pane-preview\s*\{[^}]*isolation:\s*isolate;[^}]*--preview-z-dock:\s*7;/)
  expect(components).toMatch(/\.panes\s*\{[^}]*--preview-overlay:\s*0;/)
  expect(components).toMatch(
    /@container desk \(width < theme\(--container-panes\)\)\s*\{[\s\S]*?\.panes:not\(\.panes-stage\)\s*\{[^}]*--preview-overlay:\s*1;/,
  )
  expect(components).toMatch(
    /@container desk \(width <= theme\(--container-compact\)\)\s*\{[\s\S]*?\.panes\.panes-stage\s*\{[^}]*--preview-overlay:\s*1;/,
  )
  expect(components).toMatch(/@container desk \(width < theme\(--container-list\)\)/)
  const panes = read('desk/DeskPanes.tsx')
  expect(panes).toContain("getPropertyValue('--preview-overlay')")
  expect(panes).toContain('if (next && previewOverlay && previewOpen) onTogglePreview?.()')
  expect(panes).toContain('if (isStudioModalOpen()) return')

  const preview = read('desk/useDeskPreview.ts')
  expect(preview).not.toContain('PAIR_MIN_WIDTH')
  expect(preview).not.toContain('clientWidth')
  expect(preview).toContain("getPropertyValue('--preview-overlay')")
  expect(preview).not.toContain("addEventListener('resize'")
})

test('全局层不再有裸 z-index、双写补丁与死代码', () => {
  const components = read('styles/components.css')
  const css = ['styles/base.css', 'styles/components.css', 'styles/preview-web-platforms.css'].map(read).join('\n')
  expect(css).not.toMatch(/(?<![-a-z])z-index:\s*(30|40|50|60|70|80)\s*;/)
  expect(css).not.toMatch(/(?<![-a-z])z-index:\s*(7|8)\s*;/)
  expect(css).not.toContain(':has(> .menu-popup)')
  expect(css).not.toContain('::backdrop')
  expect(css).not.toMatch(/\.menu-popup\s*\{[^}]*z-index/)
  expect(css).not.toMatch(/\.pop-panel\s*\{[^}]*z-index/)
  expect(components).toMatch(/\.overlay-positioner\s*\{\s*z-index:\s*var\(--z-popover\);\s*\}/)
  expect(components).toMatch(/\.lightbox\s*\{[^}]*z-index:\s*var\(--z-modal\);/)
  expect(components).toMatch(/\.celebration\s*\{[^}]*pointer-events:\s*none;/)
  expect(components).not.toMatch(/\.celebration\s*\{[^}]*z-index/)
  expect(components).not.toMatch(/\.ship-save-detail\s*\{[^}]*position:\s*fixed;/)
  expect(components).not.toMatch(/\.ship-save-detail\s*\{[^}]*z-index:/)
})

test('所有 Base UI Positioner 统一写在定位层，Tooltip 单独一档', () => {
  const tags = sourceFiles(src).flatMap((file) => {
    const code = readFileSync(file, 'utf8')
    return [...code.matchAll(/<[A-Za-z]+\.Positioner\b[^>]*>/g)].map((match) => ({ file, tag: match[0] }))
  })
  // 菜单浮层收口到 ui/Menu 后，剩下的定位层是菜单、下拉、弹层与 Tooltip 各一份。
  expect(tags.length).toBeGreaterThanOrEqual(8)
  expect(tags.filter(({ file }) => file.endsWith('ui/Menu.tsx'))).toHaveLength(1)
  for (const { file, tag } of tags) {
    expect(tag.includes('overlay-positioner') || tag.includes('z-[var(--z-tooltip)]'), `${file}: ${tag}`).toBe(true)
  }
})

test('模态状态只有一个来源，页面级浮层不再用 DOM 查询', () => {
  const texts = sourceFiles(src).map((file) => ({ file, text: readFileSync(file, 'utf8') }))
  for (const { file, text } of texts) {
    expect(text.includes('dialog[open]'), file).toBe(false)
    expect(text.includes("querySelector('.lightbox"), file).toBe(false)
  }
  const portals = texts.filter(({ text }) => text.includes('createPortal')).map(({ file }) => file.split('/').pop())
  expect(portals).toEqual([])
  const celebration = read('components/Celebration.tsx')
  expect(celebration).toContain('popover="manual"')
  expect(celebration).toContain('showPopover()')
  const lightbox = read('components/ImageLightbox.tsx')
  expect(lightbox).toContain('<Dialog.Root')
  expect(lightbox).toContain('<ModalMarker />')
  expect(lightbox).not.toContain('document.body.style.overflow')
  expect(lightbox).not.toContain("addEventListener('keydown'")
  const save = read('components/saveStatus.tsx')
  expect(save).toContain('<Popover.Root')
  expect(save).toContain('overlay-positioner')
  expect(save).not.toContain("addEventListener('pointerdown'")
  expect(save).not.toContain('useLayoutEffect')
  const palette = read('components/CommandPalette.tsx')
  expect(palette).toContain('<ModalMarker />')
  expect(palette).not.toContain('setStudioModal')
  expect(read('components/SearchOverlay.tsx')).not.toContain('setStudioModal')
  expect(read('components/ShortcutsDialog.tsx')).not.toContain('setStudioModal')
  expect(read('ui/Dialog.tsx')).toContain('<ModalMarker />')
  expect(read('ui/Dialog.tsx')).toContain('aria-modal="true"')
  expect(read('ui/Drawer.tsx')).toContain('<ModalMarker />')
  expect(read('ui/Drawer.tsx')).toContain('aria-modal="true"')
  expect(lightbox).toContain('aria-modal="true"')
})

test('模态登记按挂载计数：任一弹层还在，模态就仍为打开', async () => {
  expect(isStudioModalOpen()).toBe(false)
  const first = renderHook(() => useStudioModal())
  const second = renderHook(() => useStudioModal())
  expect(isStudioModalOpen()).toBe(true)
  first.unmount()
  expect(isStudioModalOpen()).toBe(true)
  second.unmount()
  // Esc 在同一按键事件里同步卸载弹层时，本次按键仍算模态打开，下一拍才注销。
  expect(isStudioModalOpen()).toBe(true)
  await new Promise((resolve) => setTimeout(resolve, 0))
  expect(isStudioModalOpen()).toBe(false)
})