import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, expect } from 'vitest'
import { BODY_INSERT_OPTIONS, type InsertableType } from '../../src/core/bodyList.ts'
import { DESK_MARK } from '../../web/src/components/deskMarks.tsx'
import { MODULE_MARK } from '../../web/src/components/moduleMarks.tsx'
import { TOOL_MARK } from '../../web/src/components/toolMarks.tsx'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../web/src')

/** 稿件台编辑器自身的界面文件；平台预览和编辑器之外的应用页面不在此列。 */
const EDITOR_SHELL_FILES = [
  'components/moduleMarks.tsx',
  'components/toolMarks.tsx',
  'components/deskMarks.tsx',
  'components/PreviewToggle.tsx',
  'components/CopyButton.tsx',
  'components/SspaiCopyDialog.tsx',
  'components/saveStatus.tsx',
  'components/StatusBadge.tsx',
  'components/FindBar.tsx',
  'components/ImageField.tsx',
  'components/VideoField.tsx',
  'components/ChipInput.tsx',
  'components/ShipPanel.tsx',
  'components/ChannelSpine.tsx',
  'components/ChannelKitPanel.tsx',
  'components/ChannelKitStage.tsx',
  'components/PyramidEditor.tsx',
  'desk/DocHeader.tsx',
  'desk/DeskPanes.tsx',
  'ui/Menu.tsx',
  'editor/ReadinessPanel.tsx',
  'editor/PreviewControls.tsx',
  'editor/PreviewFrame.tsx',
  'editor/RevisionPanel.tsx',
  'pages/ArticleBodyFields.tsx',
  'pages/OutboxDesk.tsx',
]

function expectLineMark(html: string, className: string) {
  expect(html).toMatch(/^<svg[^>]*viewBox="0 0 24 24"/)
  expect(html).toContain('fill="none"')
  expect(html).toContain('stroke="currentColor"')
  expect(html).toContain('stroke-width="1.6"')
  expect(html).toContain('stroke-linecap="round"')
  expect(html).toContain('stroke-linejoin="round"')
  expect(html).toContain('aria-hidden="true"')
  expect(html).toContain(`class="${className}"`)
  expect(html).not.toContain('lucide')
}

test('正文模块图标覆盖插入菜单的全部十种块，统一走 24 网格线图标底座', () => {
  const types = BODY_INSERT_OPTIONS.map((row) => row.type)
  expect(types).toHaveLength(10)
  expect(Object.keys(MODULE_MARK).sort()).toEqual([...types].sort())
  for (const type of types) {
    expectLineMark(
      renderToStaticMarkup(createElement(MODULE_MARK[type as InsertableType], { className: 'size-4' })),
      'size-4',
    )
  }
})

test('悬浮工具条的八枚操作图标同源，图片工具条与正文编辑区都不直接套 Lucide', () => {
  expect(Object.keys(TOOL_MARK).sort()).toEqual([
    'convert',
    'insert',
    'listStyle',
    'moveDown',
    'moveUp',
    'remove',
    'theme',
    'write',
  ])
  for (const Icon of Object.values(TOOL_MARK)) {
    expectLineMark(renderToStaticMarkup(createElement(Icon, { className: 'size-3.5' })), 'size-3.5')
  }
  const fields = readFileSync(path.join(root, 'pages/ArticleBodyFields.tsx'), 'utf8')
  const images = readFileSync(path.join(root, 'components/ImageField.tsx'), 'utf8')
  const write = readFileSync(path.join(root, 'components/LlmFieldWrite.tsx'), 'utf8')
  for (const key of ['insert', 'moveUp', 'moveDown', 'listStyle', 'convert', 'theme', 'remove']) {
    expect(fields, key).toContain(`<TOOL_MARK.${key}`)
  }
  for (const key of ['upload', 'folderOpen', 'copy']) {
    expect(images, key).toContain(`<DESK_MARK.${key}`)
  }
  expect(images).toContain('<TOOL_MARK.remove')
  expect(fields).not.toContain('lucide-react')
  expect(images).not.toContain('lucide-react')
  expect(write).toContain('<TOOL_MARK.write')
  expect(write).not.toContain('lucide-react')
})

test('稿件台编辑器外壳统一使用自绘线图标，不再引入 Lucide', () => {
  for (const Icon of Object.values(DESK_MARK)) {
    expectLineMark(renderToStaticMarkup(createElement(Icon, { className: 'size-3.5' })), 'size-3.5')
  }
  for (const file of EDITOR_SHELL_FILES) {
    expect(readFileSync(path.join(root, file), 'utf8'), file).not.toContain('lucide-react')
  }
})

test('三栏开关各用一枚可区分的自绘图标：平台栏、目录栏、预览栏互不相同', () => {
  const keys = ['panelPlatform', 'panelList', 'preview'] as const
  const marks = keys.map((key) => renderToStaticMarkup(createElement(DESK_MARK[key], { className: 'size-4' })))
  marks.forEach((html) => expectLineMark(html, 'size-4'))
  expect(new Set(marks).size).toBe(keys.length)
  expect(Object.keys(DESK_MARK)).not.toContain('panelLeft')
  const sidebar = readFileSync(path.join(root, 'components/Sidebar.tsx'), 'utf8')
  expect(sidebar).toContain('<DESK_MARK.panelPlatform')
  expect(sidebar).not.toContain('PanelLeft')
  expect(readFileSync(path.join(root, 'desk/DeskPanes.tsx'), 'utf8')).toContain('<DESK_MARK.panelList')
  expect(readFileSync(path.join(root, 'components/PreviewToggle.tsx'), 'utf8')).toContain('<DESK_MARK.preview')
})
