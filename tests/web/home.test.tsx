// @vitest-environment happy-dom
import { screen, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { expect, test } from 'vitest'
import { Home } from '../../web/src/pages/Home.tsx'
import { queuePayload } from './helpers/queue.ts'
import { renderWithProviders } from './helpers/render.tsx'
import { server } from './helpers/server.ts'

test('今日页四块按流转顺序显示真实数字、平台数与最终可读数值', async () => {
  server.use(
    http.get('/api/queue', () => HttpResponse.json(queuePayload)),
    http.get('/api/settings', () => HttpResponse.json({ platformRail: null })),
  )
  renderWithProviders(<Home />)

  expect(await screen.findByRole('heading', { name: '今日', level: 1 })).toBeTruthy()
  await waitFor(() => expect(document.querySelectorAll('.home-state')).toHaveLength(4))
  const tiles = [...document.querySelectorAll<HTMLElement>('.home-state')]
  expect(tiles.map((tile) => tile.querySelector('h2')?.textContent)).toEqual(['稿件总数', '正在撰写', '待发布', '已发布'])
  expect(tiles.map((tile) => tile.classList[1])).toEqual([
    'home-state-primary',
    'home-state-neutral',
    'home-state-secondary',
    'home-state-strong',
  ])

  const counts = tiles.map((tile) => tile.querySelector<HTMLElement>('.home-state-count')!)
  expect(counts.map((count) => count.textContent)).toEqual(['4', '2', '1', '1'])
  expect(counts.map((count) => count.style.getPropertyValue('--count'))).toEqual(['4', '2', '1', '1'])
  expect(counts.map((count) => count.querySelector('.sr-only')?.textContent)).toEqual(['4', '2', '1', '1'])
  expect(counts.every((count) => count.querySelector('.home-count-digits')?.getAttribute('aria-hidden') === 'true')).toBe(true)
  expect(counts.every((count) => count.querySelector('.home-count-digits')?.textContent === '')).toBe(true)
  expect(tiles.map((tile) => tile.querySelector('.home-state-chip')?.textContent ?? null)).toEqual([
    null,
    '2 个平台',
    '1 个平台',
    null,
  ])
  expect(document.querySelectorAll('.home-state-shape')).toHaveLength(1)
  expect(tiles[0]?.querySelector('.home-state-shape')).not.toBeNull()

  for (const selector of ['.home-archive', '.home-metric-lines', '.home-panel-meta']) {
    expect(document.querySelectorAll(selector), selector).toHaveLength(0)
  }
  expect(document.querySelectorAll('.home-metric')).toHaveLength(3)
  expect([...document.querySelectorAll('.home-metric-label')].map((label) => label.textContent)).toEqual(['内容形态', '更新', '发布'])
  const formats = [...document.querySelectorAll('.home-metric:first-child .home-metric-values span')].map((item) => item.textContent)
  expect(formats).toEqual(['长文 2', '图文 1', '视频 1'])
  expect(document.querySelector('.home-metrics')?.textContent).toContain('数据待补充 1')

  expect(document.querySelectorAll('.home-dashboard > section')).toHaveLength(1)
  expect(document.querySelectorAll('.home-dashboard a:not(.home-platform-card)')).toHaveLength(0)
  const cards = [...document.querySelectorAll<HTMLAnchorElement>('.home-platform-card')]
  expect(cards).toHaveLength(16)
  expect(cards[0]?.getAttribute('href')).toBe('/wechat')
  expect(cards[0]?.querySelector('.home-platform-total')?.textContent).toBe('2')
  expect(cards[0]?.querySelector('.home-platform-split')?.textContent).toBe('起草 1 · 发布 1')
})
