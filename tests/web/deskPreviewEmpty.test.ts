import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { copyEn } from '../../web/src/lib/copy/en.ts'
import { copyZh } from '../../web/src/lib/copy/zh.ts'

const root = dirname(fileURLToPath(import.meta.url))
const web = (file: string) => readFileSync(join(root, '../../web/src', file), 'utf8')

test('预览空态落在设备外框里，加载中只留空屏', () => {
  const empty = web('desk/DeskPreviewEmpty.tsx')
  expect(empty).toMatch(/<PreviewPane>/)
  expect(empty).toMatch(/\/app-icon\.png/)
  expect(empty).toMatch(/copy\.appTitle/)
  expect(empty).toMatch(/copy\.preview\.empty/)
  expect(empty).toMatch(/pending \? null :/)
})

test('空态文案是产品口号，不是操作指令', () => {
  for (const copy of [copyZh, copyEn]) {
    expect(copy.preview.empty.length).toBeGreaterThan(0)
    expect(copy.preview.empty).not.toMatch(/打开|选择|选中|open an? article|select|choose/i)
  }
})

test('空态跟着预览栏开合，浮层有关闭键，减少动态时不动', () => {
  const page = web('desk/DeskPage.tsx')
  expect(page).toMatch(
    /onTogglePreview=\{onTogglePreview\}[\s\S]{0,160}preview=\{<DeskPreviewEmpty pending=\{pending\} \/>\}/,
  )
  for (const file of ['pages/WechatArticles.tsx', 'pages/OutboxDesk.tsx', 'pages/DouyinDesk.tsx']) {
    expect(web(file), file).toMatch(/DeskPageFrame[\s\S]{0,200}pending=\{pendingPreview\}/)
  }
  const css = web('styles/components.css')
  expect(css).toMatch(/\.preview-empty \{[^}]*justify-content: center;/)
  expect(css).toMatch(
    /@media \(prefers-reduced-motion: no-preference\) \{\s*\.preview-empty \{\s*animation: preview-empty-in var\(--duration-panel\) var\(--ease-effect\) both;/,
  )
})
