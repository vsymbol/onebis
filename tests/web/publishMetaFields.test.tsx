// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { useState } from 'react'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { PublishMetaFields } from '../../web/src/components/PublishMetaFields.tsx'
import { metaOf, type PublishMetaShot } from '../../web/src/lib/publishMeta.ts'
import { renderWithProviders } from './helpers/render.tsx'

function Harness({ line, initial, onSave }: { line: string; initial?: Partial<PublishMetaShot>; onSave?: () => void }) {
  const [meta, setMeta] = useState<PublishMetaShot>(() => metaOf(initial))
  return (
    <div className="body-edit">
      <PublishMetaFields
        line={line}
        id="doc-1"
        meta={meta}
        onChange={(next) => setMeta((current) => (typeof next === 'function' ? next(current) : next))}
        onSave={onSave ?? (() => {})}
      />
      <output data-testid="meta">{JSON.stringify(meta)}</output>
    </div>
  )
}

function currentMeta(): PublishMetaShot {
  return JSON.parse(screen.getByTestId('meta').textContent ?? '{}') as PublishMetaShot
}

test('摘要和封面按固定顺序排在发布设置前，设置组用一张分组卡', () => {
  const { container } = renderWithProviders(<Harness line="sspai" initial={{ declaration: 'direct-interest' }} />)
  expect(container.querySelector('select')).toBeNull()

  const summary = screen.getByLabelText('摘要')
  const cover = container.querySelector('[data-edit="head.cover"]')!
  const heading = screen.getByRole('heading', { name: '发布设置' })
  expect(summary.compareDocumentPosition(cover) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(cover.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

  const section = heading.closest('section')!
  const rows = [...section.querySelectorAll('.publish-setting')]
  expect(rows.map((row) => row.querySelector('.publish-setting-label')?.textContent)).toEqual(['标签', '利益声明'])
  expect(screen.getByRole('combobox', { name: '利益声明' }).getAttribute('data-edit')).toBe('field.meta.declaration')
})

test('应用汇设置组按分类、标签、链接、价格排，不渲染原生下拉', () => {
  renderWithProviders(<Harness line="appinn" />)
  const section = screen.getByRole('heading', { name: '发布设置' }).closest('section')!
  const rows = [...section.querySelectorAll('.publish-setting-label')].map((label) => label.textContent)
  expect(rows).toEqual(['分类', '标签', '官网或商店链接', '价格说明'])
  expect(within(section).queryByRole('combobox')).toBeNull()
})

test('只有一个设置项时只显示单行属性，不出现分组标题和卡片', () => {
  const { container } = renderWithProviders(<Harness line="v2ex" initial={{ node: '分享创造' }} />)
  expect(screen.queryByRole('heading', { name: '发布设置' })).toBeNull()
  expect(container.querySelector('.publish-settings-card')).toBeNull()
  expect(screen.getByLabelText('节点').getAttribute('data-edit')).toBe('field.meta.node')
  expect(screen.getByText('节点')).toBeTruthy()
})

test('没有发布字段的平台不渲染发布设置', () => {
  const { container } = renderWithProviders(<Harness line="zhihu" />)
  expect(container.querySelector('.publish-settings')).toBeNull()
  expect(container.querySelector('.body-card')).toBeNull()
})

test('利益声明使用菜单选择，改选后立即提交并保存', async () => {
  const user = userEvent.setup()
  const onSave = vi.fn()
  renderWithProviders(<Harness line="sspai" onSave={onSave} />)

  await user.click(screen.getByRole('combobox', { name: '利益声明' }))
  await user.click(await screen.findByRole('option', { name: '营销推广' }))
  expect(currentMeta().declaration).toBe('marketing')
  expect(onSave).toHaveBeenCalledTimes(1)
})

test('标签支持回车、逗号、失焦拆分，去重并阻止空签，退格删除最后一个', async () => {
  const user = userEvent.setup()
  const onSave = vi.fn()
  renderWithProviders(<Harness line="sspai" initial={{ tags: ['旧标签'] }} onSave={onSave} />)
  const input = screen.getByLabelText('标签') as HTMLInputElement

  await user.type(input, 'React{Enter}')
  expect(currentMeta().tags).toEqual(['旧标签', 'React'])

  await user.type(input, 'Vue,')
  expect(currentMeta().tags).toEqual(['旧标签', 'React', 'Vue'])

  await user.type(input, 'React{Enter}')
  expect(currentMeta().tags).toEqual(['旧标签', 'React', 'Vue'])

  await user.type(input, 'TypeScript')
  await user.tab()
  expect(currentMeta().tags).toEqual(['旧标签', 'React', 'Vue', 'TypeScript'])
  expect(onSave).toHaveBeenCalled()
  expect(input.value).toBe('')

  await user.click(input)
  await user.keyboard('{Backspace}')
  expect(currentMeta().tags).toEqual(['旧标签', 'React', 'Vue'])

  await user.click(screen.getByRole('button', { name: '删除标签 Vue' }))
  expect(currentMeta().tags).toEqual(['旧标签', 'React'])
})

test('设置行聚焦只描当前行外框，不铺整卡底色，顶栏实时状态已移除', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '../../web/src')
  const css = readFileSync(join(root, 'styles/components.css'), 'utf8')
  const focusRule = css.match(/\.publish-setting:focus-within,[\s\S]*?\{([^}]*)\}/)?.[1] ?? ''
  expect(focusRule).toContain('box-shadow: 0 0 0 --spacing(0.5) var(--color-accent)')
  expect(focusRule).not.toContain('background')
  expect(css).not.toContain('.ship-head-actions .manuscript-status')
  expect(css).toContain('.ship-statusbar .manuscript-status')
})

test('标签粘贴含空白和逗号的文本时一次拆成多个签', async () => {
  const user = userEvent.setup()
  renderWithProviders(<Harness line="sspai" />)
  const input = screen.getByLabelText('标签') as HTMLInputElement
  await user.click(input)
  await user.paste('#设计, 工具  React')
  expect(currentMeta().tags).toEqual(['设计', '工具', 'React'])
  expect(input.value).toBe('')
})