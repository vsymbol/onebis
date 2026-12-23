// @vitest-environment happy-dom
import { cleanup, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { defaultPlatformRail, type PlatformRail } from '../../src/core/manuscript.ts'
import { setColorSchemePreference } from '../../web/src/lib/colorScheme.ts'
import type { QueuePayload, SettingsPayload } from '../../web/src/lib/http.ts'
import { SettingsPage } from '../../web/src/pages/Settings.tsx'
import { renderWithProviders } from './helpers/render.tsx'
import { server } from './helpers/server.ts'

function settingsFixture(overrides: Partial<SettingsPayload> = {}): SettingsPayload {
  return {
    contentRoot: { path: '/tmp/onebis-running', saved: null, exists: true, locked: false },
    platformRail: defaultPlatformRail(),
    home: '/tmp/onebis-home',
    version: '0.1.0-test',
    ...overrides,
  }
}

const emptyQueue: QueuePayload = { draft: [], review: [], published: [], readErrors: [] }

function renderSettings() {
  renderWithProviders(<SettingsPage />)
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('studio-locale', 'zh')
  setColorSchemePreference('system')
})

afterEach(() => {
  cleanup()
  localStorage.clear()
  setColorSchemePreference('system')
})

test('内容目录可编辑、可通过目录弹窗选择并保存，侧栏平台、主题和语言都会持久化', async () => {
  const user = userEvent.setup()
  let current = settingsFixture()
  const patches: Array<Record<string, unknown>> = []
  server.use(
    http.get('/api/settings', () => HttpResponse.json(current)),
    http.patch('/api/settings', async ({ request }) => {
      const body = (await request.json()) as { contentRoot?: string; platformRail?: PlatformRail }
      patches.push(body)
      if (body.contentRoot) current = { ...current, contentRoot: { ...current.contentRoot, saved: body.contentRoot } }
      if (body.platformRail) current = { ...current, platformRail: body.platformRail }
      return HttpResponse.json(current)
    }),
    http.get('/api/queue', () =>
      HttpResponse.json({
        ...emptyQueue,
        draft: [
          {
            collection: 'wechat.articles',
            id: 'a1',
            title: '一篇稿件',
            stage: 'draft',
            contentType: 'article',
            publishedBehind: false,
            href: '/wechat/articles/a1',
            publishedAt: null,
            updatedAt: '2026-12-23T00:00:00.000Z',
            nextAction: 'write',
          },
        ],
      }),
    ),
    http.get('/api/browse', ({ request }) => {
      const dir = new URL(request.url).searchParams.get('path')
      return HttpResponse.json({
        entries: dir === '/tmp/onebis-home' ? [{ name: 'my-content', path: '/tmp/onebis-picker-target' }] : [],
      })
    }),
  )
  renderSettings()

  expect(await screen.findByRole('heading', { name: '设置', level: 1 })).toBeTruthy()
  const input = screen.getByRole('textbox', { name: '稿件目录' }) as HTMLInputElement
  expect(input.value).toBe('/tmp/onebis-running')
  const save = screen.getByRole('button', { name: '保存' }) as HTMLButtonElement
  expect(save.disabled).toBe(true)
  expect(await screen.findByText('共 1 篇稿件')).toBeTruthy()

  await user.click(screen.getByRole('button', { name: '选择…' }))
  const picker = await screen.findByRole('dialog', { name: '选择稿件目录' })
  await user.click(await within(picker).findByRole('button', { name: 'my-content' }))
  expect(await within(picker).findByText('这个目录没有子文件夹')).toBeTruthy()
  await user.click(within(picker).getByRole('button', { name: '使用此文件夹' }))
  expect(input.value).toBe('/tmp/onebis-picker-target')
  expect(save.disabled).toBe(false)

  await user.click(save)
  await waitFor(() =>
    expect(patches.some((patch) => patch.contentRoot === '/tmp/onebis-picker-target')).toBe(true),
  )
  expect(await screen.findByText(/重启 Onebis 后，内容目录将切换到 \/tmp\/onebis-picker-target/)).toBeTruthy()

  const zhihu = document.querySelector('.platform-row[data-platform="zhihu"]') as HTMLElement
  const railSwitch = within(zhihu).getByRole('switch', { name: '在侧栏显示知乎' })
  expect(railSwitch.getAttribute('aria-checked')).toBe('true')
  await user.click(railSwitch)
  await waitFor(() => expect(current.platformRail.hidden).toContain('zhihu'))
  expect(railSwitch.getAttribute('aria-checked')).toBe('false')
  expect(patches.some((patch) => Array.isArray((patch.platformRail as PlatformRail | undefined)?.hidden))).toBe(true)

  const theme = screen.getByRole('group', { name: '主题' })
  await user.click(within(theme).getByRole('button', { name: '暗色' }))
  expect(localStorage.getItem('color-scheme')).toBe('dark')

  const language = screen.getByRole('group', { name: '语言' })
  await user.click(within(language).getByRole('button', { name: 'English' }))
  expect(localStorage.getItem('studio-locale')).toBe('en')
  expect(await screen.findByRole('heading', { name: 'Settings', level: 1 })).toBeTruthy()
})

test('环境变量锁定时目录只读；侧栏保存失败会回滚并提示错误', async () => {
  const user = userEvent.setup()
  const current = settingsFixture({
    contentRoot: { path: '/env/content', saved: null, exists: true, locked: true },
  })
  const onPatch = vi.fn()
  server.use(
    http.get('/api/settings', () => HttpResponse.json(current)),
    http.patch('/api/settings', async ({ request }) => {
      onPatch(await request.json())
      return HttpResponse.json({ error: '侧栏设置写入失败' }, { status: 500 })
    }),
    http.get('/api/queue', () => HttpResponse.json(emptyQueue)),
  )
  renderSettings()

  const input = (await screen.findByRole('textbox', { name: '稿件目录' })) as HTMLInputElement
  expect(input.disabled).toBe(true)
  expect(screen.queryByRole('button', { name: '选择…' })).toBeNull()
  expect(screen.queryByRole('button', { name: '保存' })).toBeNull()
  expect(screen.getByText(/内容目录由 STUDIO_CONTENT_ROOT 环境变量控制/)).toBeTruthy()

  const weibo = document.querySelector('.platform-row[data-platform="weibo"]') as HTMLElement
  const railSwitch = within(weibo).getByRole('switch', { name: '在侧栏显示微博' })
  await user.click(railSwitch)
  expect(await screen.findByRole('alert')).toHaveProperty('textContent', '侧栏设置写入失败')
  await waitFor(() => expect(railSwitch.getAttribute('aria-checked')).toBe('true'))
  expect(onPatch).toHaveBeenCalledTimes(1)
  expect(current.platformRail.hidden).not.toContain('weibo')
})
