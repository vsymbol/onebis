import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const root = dirname(fileURLToPath(import.meta.url))
const src = (file: string) => readFileSync(join(root, '../..', file), 'utf8')

test('宽屏预览：保留正文栏顶栏与浏览器圆角，在真实预览栏上平滑插值', () => {
  const components = src('web/src/styles/components.css')
  const frame = src('web/src/editor/PreviewFrame.tsx')

  // 展开后从顶栏下沿开始，顶栏仍留在上方可点；预览栏铺开时不改写浏览器外框的圆角、描边和投影。
  expect(components).toMatch(/\.panes:not\(\.panes-stage\):has\(\.ship-head\) \.pane-preview\.pane-preview-wide \{\s*top: var\(--spacing-head\);\s*\}/)
  expect(components).toMatch(/\.pane-preview\.pane-preview-wide \{\s*inset: 0;\s*\}/)
  expect(components).not.toMatch(/\.pane-preview-wide \.device-browser \{[^}]*\}/)
  expect(components).toMatch(/\.device-browser \{[^}]*border-radius: var\(--radius-xl\);[^}]*box-shadow: var\(--ring-hairline-strong\), var\(--shadow-card\);/)
  // 展开层与收起途中的暂留层共用定位、层级与底色。
  expect(components).toMatch(
    /\.pane-preview\.pane-preview-wide,\s*\.pane-preview-wide-motion \{\s*position: absolute;\s*z-index: 25;\s*grid-area: auto;\s*background: var\(--color-grouped\);\s*\}/,
  )
  // 几何过渡读主题时长与减速曲线，减弱动态时直接落定；预览栏不再使用文档级快照变形。
  expect(frame).toContain('prefersReducedMotion()')
  expect(frame).toContain("cssTimeMs('--duration-exp-fast', 350)")
  expect(frame).toContain("cssEasing('--ease-effect', 'cubic-bezier(0.22, 1, 0.36, 1)')")
  expect(frame).toContain('node.animate(')
  expect(frame).toContain("'pane-preview-wide-motion'")
  expect(frame).not.toContain('document.startViewTransition')
})
