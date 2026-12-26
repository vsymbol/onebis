import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test, expect } from 'vitest'
import { fileURLToPath } from 'node:url'

const root = dirname(fileURLToPath(import.meta.url))
const src = (file: string) => readFileSync(join(root, '../../web/src', file), 'utf8')

test('筛选、阶段、预览和页签共用 .seg 皮肤，不再各写一套分段', () => {
  const status = src('components/StatusBadge.tsx')
  const preview = src('editor/PreviewScenes.tsx')
  const skills = src('pages/Skills.tsx')
  const control = src('ui/SegmentedControl.tsx')

  expect(status).toMatch(/<nav className="seg seg--dense seg--slider status-filter"/)
  expect(status).toMatch(/className="seg__scroll"/)
  expect(preview).toMatch(/<nav className="seg seg--dense seg--slider seg--equal"/)
  expect(skills).toMatch(/<Tabs\.Root/)
  expect(skills).toMatch(/<Tabs\.List\s+className="seg seg--dense skills-tabs"/)
  expect(skills).toMatch(/<Tabs\.Tab[^>]*className="seg__item"/)
  expect(skills).toMatch(/<Tabs\.Panel/)
  expect(skills.includes('role="tablist"')).toBe(false)

  for (const file of [
    'components/StatusBadge.tsx',
    'editor/PreviewScenes.tsx',
    'pages/Skills.tsx',
    'ui/SegmentedControl.tsx',
  ]) {
    expect(src(file).includes('desk-seg')).toBe(false)
  }

  expect(control).toMatch(/className="seg__group"/)
  expect(control).toMatch(/className="seg__item"/)
  expect(control.includes('rounded-track')).toBe(false)
  expect(control.includes('bg-fill')).toBe(false)
})

test('预览场景只有一个状态来源和一个设备挂载入口', () => {
  const frame = src('editor/PreviewFrame.tsx')
  const scenes = src('editor/PreviewScenes.tsx')
  const platforms = [
    'editor/OutboxPreview.tsx',
    'editor/ReaderPreview.tsx',
    'editor/BlockPlatformPreview.tsx',
    'pages/DouyinDesk.tsx',
  ].map(src).join('\n')

  // 手机外框和浏览器工具栏各挂一处场景切换条（浏览器那处尾部接宽屏开关）。
  expect(frame.match(/<PreviewScenes(?=[\s/>])/g)).toHaveLength(2)
  expect(frame).toMatch(/<PreviewSceneProvider/)
  expect(scenes.match(/morphPreview\(/g)).toHaveLength(1)
  expect(platforms).not.toMatch(/<PreviewScenes/)
  expect(platforms).not.toMatch(/useState\(scenes\[0\]/)
  expect(platforms).toMatch(/<PreviewSceneContent>/)
})
