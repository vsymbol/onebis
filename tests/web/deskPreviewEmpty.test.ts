import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { copyEn } from '../../web/src/lib/copy/en.ts'
import { copyZh } from '../../web/src/lib/copy/zh.ts'

const root = dirname(fileURLToPath(import.meta.url))
const web = (file: string) => readFileSync(join(root, '../../web/src', file), 'utf8')

test('预览空态只留文字标和说明，加载中只留空屏', () => {
  const empty = web('desk/DeskPreviewEmpty.tsx')
  expect(empty).toMatch(/<PreviewPane>/)
  expect(empty).not.toMatch(/app-icon|preview-empty-mark/)
  expect(empty).toMatch(/<Wordmark className="preview-empty-wordmark" \/>/)
  expect(empty).toMatch(/copy\.preview\.empty/)
  expect(empty).toMatch(/pending \? null :/)
})

test('暗色渠道的黑底屏幕给品牌空态换深色台面字色，色值只写在主题里', () => {
  const lines = /\.device-channel-douyin \.preview-empty,\n\.device-channel-wechat-channels \.preview-empty,\n\.device-channel-x \.preview-empty \{\s*--color-ink: oklch\(91\.4% 0\.008 256\);\s*--color-muted: oklch\(74% 0\.010 256\);\s*--color-accent: oklch\(82\.9% 0\.085 261\);/
  expect(web('styles/theme.css')).toMatch(lines)
  expect(web('styles/components.css')).not.toMatch(/preview-empty[^{]*\{[^}]*oklch\(/)
})

test('空态文案说明预览会显示什么，不是操作指令', () => {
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
    /\.preview-empty-wordmark \{\s*font-size: var\(--text-wordmark-lg\);\s*line-height: var\(--text-wordmark-lg--line-height\);\s*letter-spacing: var\(--text-wordmark-lg--letter-spacing\);/,
  )
  expect(css).toMatch(/\.preview-empty-slogan \{\s*margin: --spacing\(3\) 0 0;\s*font-size: var\(--text-base\);/)
  expect(css).not.toMatch(/\.preview-empty-(?:mark|logo)\b/)
  expect(css).toMatch(
    /@media \(prefers-reduced-motion: no-preference\) \{\s*\.preview-empty \{\s*animation: preview-empty-in var\(--duration-panel\) var\(--ease-effect\) both;/,
  )
})
