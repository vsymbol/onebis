// @vitest-environment happy-dom
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { expect, test, vi } from 'vitest'
import { ShipPanel } from '../../web/src/components/ShipPanel.tsx'
import type { ShipMeta } from '../../web/src/lib/http.ts'
import { renderWithProviders } from './helpers/render.tsx'

function channelsMeta(overrides: Partial<ShipMeta> = {}): ShipMeta {
  return {
    ship: { 'wechat-channels': { url: '', stats: null } },
    publishedAt: null,
    ...overrides,
  }
}

test('没有发布日期时不显示文字提示，面板只列出当前平台的一周指标', () => {
  renderWithProviders(<ShipPanel line="wechat-channels" meta={channelsMeta()} saving={false} onSave={vi.fn()} />)

  expect(screen.getByRole('heading', { name: '发布记录' })).toBeTruthy()
  expect(screen.queryByText('发布后自动填入日期')).toBeNull()
  expect(document.querySelector('.ship-panel-date')).toBeNull()
  for (const label of ['点赞', '转发', '喜欢', '评论', '朋友关注']) {
    expect(screen.getByLabelText(label)).toBeTruthy()
  }
  expect(screen.getByRole('button', { name: '粘贴链接' })).toBeTruthy()
})

test('一周数据按指标逐项保存为结构化数字，并自动记录采集日期', async () => {
  const user = userEvent.setup()
  const onSave = vi.fn()
  renderWithProviders(<ShipPanel line="wechat-channels" meta={channelsMeta()} saving={false} onSave={onSave} />)

  await user.type(screen.getByLabelText('点赞'), '514')
  await user.tab()

  await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
  const [patch, field] = onSave.mock.calls[0] as [Parameters<typeof onSave>[0], string]
  expect(field).toBe('一周数据')
  const stats = patch.ship?.['wechat-channels']?.stats
  expect(stats?.metrics).toEqual({ like: 514 })
  expect(stats?.capturedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/)
})

test('已有数据时显示各项数字、采集日期和发布阶段记下的日期，清空一项时只清除该指标', async () => {
  const user = userEvent.setup()
  const onSave = vi.fn()
  const meta = channelsMeta({
    publishedAt: '2026-12-01',
    ship: {
      'wechat-channels': {
        url: 'https://channels.example.com/a',
        stats: { capturedAt: '2026-12-08', metrics: { like: 514, share: 16000 } },
      },
    },
  })
  renderWithProviders(<ShipPanel line="wechat-channels" meta={meta} saving={false} onSave={onSave} />)

  expect((screen.getByLabelText('点赞') as HTMLInputElement).value).toBe('514')
  expect((screen.getByLabelText('转发') as HTMLInputElement).value).toBe('16000')
  expect((screen.getByLabelText('喜欢') as HTMLInputElement).value).toBe('')
  expect(screen.getByText('2026-12-01')).toBeTruthy()
  expect(screen.getByText('2026-12-08')).toBeTruthy()
  expect(screen.getByRole('link', { name: '打开链接' })).toBeTruthy()

  await user.clear(screen.getByLabelText('点赞'))
  await user.tab()
  await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
  expect(onSave.mock.calls[0]?.[0].ship?.['wechat-channels']?.stats?.metrics).toEqual({ like: null })
})

test('布尔指标按平台注册表保存，发布链接可从剪贴板读入', async () => {
  const user = userEvent.setup()
  const onSave = vi.fn()
  Object.defineProperty(navigator, 'clipboard', {
    value: { readText: async () => '分享链接 https://www.appinn.com/demo/ 收录了' },
    configurable: true,
  })
  renderWithProviders(
    <ShipPanel
      line="appinn"
      meta={{ ship: { appinn: { url: '', stats: null } }, publishedAt: null }}
      saving={false}
      onSave={onSave}
    />,
  )

  await user.click(screen.getByRole('combobox', { name: '是否被收录' }))
  await user.click(await screen.findByRole('option', { name: '已收录' }))
  await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1))
  expect(onSave.mock.calls[0]?.[0].ship?.appinn?.stats?.metrics).toEqual({ listed: true })

  await user.click(screen.getByRole('button', { name: '粘贴链接' }))
  await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2))
  expect(onSave.mock.calls[1]?.[0].ship?.appinn?.url).toBe('https://www.appinn.com/demo/')
})

test('保存进行中不锁住其余指标，连续填完五项也不会丢字', async () => {
  const user = userEvent.setup()
  const onSave = vi.fn()
  renderWithProviders(<ShipPanel line="wechat-channels" meta={channelsMeta()} saving onSave={onSave} />)
  const values: [string, string][] = [['点赞', '514'], ['转发', '1410'], ['喜欢', '399'], ['评论', '39'], ['朋友关注', '6']]
  for (const [label, value] of values) {
    const input = screen.getByRole('textbox', { name: label }) as HTMLInputElement
    expect(input.disabled).toBe(false)
    await user.type(input, value)
  }
  await user.tab()
  await waitFor(() => expect(onSave).toHaveBeenCalledTimes(values.length))
  expect(onSave.mock.calls.map(([patch]) => patch.ship?.['wechat-channels']?.stats?.metrics)).toEqual([
    { like: 514 },
    { share: 1410 },
    { love: 399 },
    { comment: 39 },
    { friendFollow: 6 },
  ])
})
