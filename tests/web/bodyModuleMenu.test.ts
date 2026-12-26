import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, expect } from 'vitest'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../web/src')

test('模块名单共用菜单基础设施，悬停与按压只走外描轮廓一条规则', () => {
  const fields = readFileSync(path.join(root, 'pages/ArticleBodyFields.tsx'), 'utf8')
  const header = readFileSync(path.join(root, 'desk/DocHeader.tsx'), 'utf8')
  const menu = readFileSync(path.join(root, 'ui/Menu.tsx'), 'utf8')
  const css = readFileSync(path.join(root, 'styles/components.css'), 'utf8')
  for (const [name, src] of [['正文工具条', fields], ['顶栏更多', header]] as const) {
    expect(src, name).not.toMatch(/Menu\.(Root|Portal|Positioner|Popup)/)
    expect(src, name).not.toContain("'menu-hit cursor-default")
  }
  expect(fields).toMatch(/<MenuShell/)
  expect(fields).toMatch(/<MenuChoiceItem/)
  expect(header).toMatch(/<MenuShell/)
  expect(header).toMatch(/<MenuItem/)
  expect(menu).toMatch(/const MENU_ITEM_CLASS = 'menu-hit/)
  expect(menu).toMatch(/export function MenuShell/)
  expect(menu).toMatch(/export function MenuChoiceItem/)
  // 单选行不再另写一份悬停规则；菜单行的悬停、键盘指向和聚焦只保留一条外描线规则。
  expect(css).not.toMatch(/\.menu-hit\.menu-choice:hover/)
  expect(css).not.toMatch(/\.menu-hit\.menu-choice\[data-highlighted\]/)
  expect(css).toMatch(/\.menu-hit:focus-visible:not\(\[data-disabled\]\),[\s\S]{0,400}box-shadow: var\(--ring-hover\);/)
  expect(css).toMatch(/\.menu-hit:hover:not\(\[data-disabled\]\),[\s\S]{0,600}box-shadow: var\(--ring-hover\);/)
  expect(css).not.toMatch(/\.menu-hit:hover[^{]*\{[^}]*background:\s*var\(--color-hover\)/)
  expect(css).not.toMatch(/\.menu-hit[^{}]*is-danger:hover[^{]*\{[^}]*background:/)
  expect(css).toMatch(/\.button-bare, \.field-add, \.menu-hit, \.status-picker-item\):active:not\([^}]*background-image: linear-gradient\(var\(--color-fill-active\)/)
  expect(css).toMatch(/\.button-bare, \.field-add, \.menu-hit, \.status-picker-item\):active:not\([^}]*box-shadow: var\(--ring-hover\)/)
})