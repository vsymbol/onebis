// @vitest-environment happy-dom
import { useState } from 'react'
import { screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { PublishCoverField, PublishMetaFields } from '../../web/src/components/PublishMetaFields.tsx'
import { metaOf, type PublishMetaShot } from '../../web/src/lib/publishMeta.ts'
import { renderWithProviders } from './helpers/render.tsx'

function Harness({ line, initial, onSave }: { line: string; initial?: Partial<PublishMetaShot>; onSave?: () => void }) {
  const [meta, setMeta] = useState<PublishMetaShot>(() => metaOf(initial))
  const onChange = (next: PublishMetaShot | ((current: PublishMetaShot) => PublishMetaShot)) =>
    setMeta((current) => (typeof next === 'function' ? next(current) : next))
  return (
    <div className="body-edit">
      <PublishCoverField line={line} id="doc-1" meta={meta} onChange={onChange} onSave={onSave ?? (() => {})} />
      <div data-testid="body-slot" />
      <PublishMetaFields line={line} id="doc-1" meta={meta} onChange={onChange} onSave={onSave ?? (() => {})} />
      <output data-testid="meta">{JSON.stringify(meta)}</output>
    </div>
  )
}

function currentMeta(): PublishMetaShot {
  return JSON.parse(screen.getByTestId('meta').textContent ?? '{}') as PublishMetaShot
}

test('封面框按平台声明比例显示，并在封面名下方提示建议尺寸', () => {
  const sspai = renderWithProviders(<Harness line="sspai" initial={{ coverFile: 'cover.png' }} />)
  const sspaiFrame = sspai.container.querySelector('.image-frame') as HTMLElement
  expect(sspaiFrame.style.aspectRatio).toBe('4 / 3')
  expect(sspai.container.querySelector('.body-card-figure .body-stats')?.textContent).toBe('4:3\n1600×1200')
  sspai.unmount()

  const juejin = renderWithProviders(<Harness line="juejin" initial={{ coverFile: 'cover.png' }} />)
  const juejinFrame = juejin.container.querySelector('.image-frame') as HTMLElement
  expect(juejinFrame.style.aspectRatio).toBe('16 / 9')
  expect(juejin.container.querySelector('.body-card-figure .body-stats')?.textContent).toBe('16:9\n1303×734')
})

test('封面排在标题后、正文前；摘要在正文后，设置组用一张白卡', () => {
  const { container } = renderWithProviders(<Harness line="sspai" initial={{ declaration: 'direct-interest' }} />)
  expect(container.querySelector('select')).toBeNull()

  const summary = screen.getByLabelText('摘要')
  const bodySlot = screen.getByTestId('body-slot')
  const cover = container.querySelector('[data-edit="head.cover"]')!
  const coverNote = cover.closest('.image-field')?.querySelector('.image-field-note button.field-row')
  expect(coverNote?.textContent).toContain('生图说明')
  expect(coverNote?.textContent).not.toContain('封面 · ')
  const heading = screen.getByRole('heading', { name: '发布信息' })
  expect(cover.compareDocumentPosition(bodySlot) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(bodySlot.compareDocumentPosition(summary) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  expect(summary.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

  const section = heading.closest('section')!
  expect(section.getAttribute('data-edit')).toBe('field.meta')
  const card = section.querySelector('.publish-info-card')!
  expect(heading.parentElement).toBe(section)
  expect(heading.nextElementSibling).toBe(card)
  expect(card.contains(heading)).toBe(false)
  const rows = [...section.querySelectorAll('.publish-info-row')]
  expect(rows.map((row) => row.querySelector('.publish-info-row-label')?.textContent)).toEqual(['标签', '利益声明'])
  expect(screen.getByRole('combobox', { name: '利益声明' }).getAttribute('data-edit')).toBe('field.meta.declaration')
})

test('应用汇设置组按分类、标签、链接、价格排，不渲染原生下拉', () => {
  renderWithProviders(<Harness line="appinn" />)
  const section = screen.getByRole('heading', { name: '发布信息' }).closest('section')!
  const rows = [...section.querySelectorAll('.publish-info-row-label')].map((label) => label.textContent)
  expect(rows).toEqual(['分类', '标签', '官网或商店链接', '价格说明'])
  expect(within(section).queryByRole('combobox')).toBeNull()
})

test('只有一个设置项时也共用同一张白卡，左侧块名槽写发布信息', () => {
  const { container } = renderWithProviders(<Harness line="v2ex" initial={{ node: '分享创造' }} />)
  const heading = screen.getByRole('heading', { name: '发布信息' })
  const section = heading.closest('section')!
  const card = section.querySelector('.publish-info-card')!
  expect(card.contains(heading)).toBe(false)
  expect([...card.querySelectorAll('.publish-info-row-label')].map((label) => label.textContent)).toEqual(['节点'])
  expect(container.querySelector('.publish-info-single')).toBeNull()
  expect(screen.getByLabelText('节点').getAttribute('data-edit')).toBe('field.meta.node')
})

test('没有发布字段的平台不渲染发布信息', () => {
  const { container } = renderWithProviders(<Harness line="zhihu" />)
  expect(container.querySelector('.publish-info')).toBeNull()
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

test('标签粘贴含空白和逗号的文本时一次拆成多个签', async () => {
  const user = userEvent.setup()
  renderWithProviders(<Harness line="sspai" />)
  const input = screen.getByLabelText('标签') as HTMLInputElement
  await user.click(input)
  await user.paste('#设计, 工具  React')
  expect(currentMeta().tags).toEqual(['设计', '工具', 'React'])
  expect(input.value).toBe('')
})