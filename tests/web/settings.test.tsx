// @vitest-environment happy-dom
import { screen, waitFor, within } from '@testing-library/react'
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

beforeEach(() => {
  setColorSchemePreference('system')
})

afterEach(() => {
  setColorSchemePreference('system')
})

test('内容目录可编辑、可通过目录弹窗选择并保存，平台栏、主题和语言都会持久化', async () => {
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
  renderWithProviders(<SettingsPage />)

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
  expect(await screen.findByText(/重启 onebis 后，内容目录将切换到 \/tmp\/onebis-picker-target/)).toBeTruthy()

  expect(screen.getByRole('heading', { name: '平台栏', level: 2 })).toBeTruthy()
  expect(screen.getByText('已显示 16/16')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '选择平台…' }))
  const platformDialog = await screen.findByRole('dialog', { name: '选择稿件平台' })
  expect(within(platformDialog).getByText('已显示 16/16')).toBeTruthy()
  const zhihu = platformDialog.querySelector('.platform-row[data-platform="zhihu"]') as HTMLElement
  const railCheckbox = within(zhihu).getByRole('checkbox', { name: '在平台栏显示知乎' })
  expect(railCheckbox.getAttribute('aria-checked')).toBe('true')
  await user.click(railCheckbox)
  await waitFor(() => expect(current.platformRail.hidden).toContain('zhihu'))
  expect(railCheckbox.getAttribute('aria-checked')).toBe('false')
  expect(within(platformDialog).getByText('已显示 15/16')).toBeTruthy()
  expect(patches.some((patch) => Array.isArray((patch.platformRail as PlatformRail | undefined)?.hidden))).toBe(true)

  const selectAll = within(platformDialog).getByRole('checkbox', { name: '全选' })
  expect(selectAll.getAttribute('aria-checked')).toBe('mixed')
  await user.click(selectAll)
  await waitFor(() => expect(current.platformRail.hidden).toEqual([]))
  expect(selectAll.getAttribute('aria-checked')).toBe('true')
  await user.click(selectAll)
  await waitFor(() => expect(current.platformRail.hidden).toHaveLength(16))
  expect(selectAll.getAttribute('aria-checked')).toBe('false')
  await user.click(selectAll)
  await waitFor(() => expect(current.platformRail.hidden).toEqual([]))
  expect(selectAll.getAttribute('aria-checked')).toBe('true')
  await user.click(within(platformDialog).getByRole('button', { name: '完成' }))
  expect(screen.queryByRole('dialog', { name: '选择稿件平台' })).toBeNull()

  const theme = screen.getByRole('group', { name: '主题' })
  await user.click(within(theme).getByRole('button', { name: '暗色' }))
  expect(localStorage.getItem('color-scheme')).toBe('dark')

  const language = screen.getByRole('group', { name: '语言' })
  await user.click(within(language).getByRole('button', { name: 'English' }))
  expect(localStorage.getItem('studio-locale')).toBe('en')
  expect(await screen.findByRole('heading', { name: 'Settings', level: 1 })).toBeTruthy()
})

test('环境变量锁定时目录只读；平台栏保存失败会回滚并提示错误', async () => {
  const user = userEvent.setup()
  const current = settingsFixture({
    contentRoot: { path: '/env/content', saved: null, exists: true, locked: true },
  })
  const onPatch = vi.fn()
  server.use(
    http.get('/api/settings', () => HttpResponse.json(current)),
    http.patch('/api/settings', async ({ request }) => {
      onPatch(await request.json())
      return HttpResponse.json({ error: '平台栏设置写入失败' }, { status: 500 })
    }),
    http.get('/api/queue', () => HttpResponse.json(emptyQueue)),
  )
  renderWithProviders(<SettingsPage />)

  const input = (await screen.findByRole('textbox', { name: '稿件目录' })) as HTMLInputElement
  expect(input.disabled).toBe(true)
  expect(screen.queryByRole('button', { name: '选择…' })).toBeNull()
  expect(screen.queryByRole('button', { name: '保存' })).toBeNull()
  expect(screen.getByText(/内容目录由 STUDIO_CONTENT_ROOT 环境变量控制/)).toBeTruthy()

  await user.click(screen.getByRole('button', { name: '选择平台…' }))
  const platformDialog = await screen.findByRole('dialog', { name: '选择稿件平台' })
  const weibo = platformDialog.querySelector('.platform-row[data-platform="weibo"]') as HTMLElement
  const railCheckbox = within(weibo).getByRole('checkbox', { name: '在平台栏显示微博' })
  await user.click(railCheckbox)
  expect(await within(platformDialog).findByRole('alert')).toHaveProperty('textContent', '平台栏设置写入失败')
  await waitFor(() => expect(railCheckbox.getAttribute('aria-checked')).toBe('true'))
  expect(onPatch).toHaveBeenCalledTimes(1)
  expect(current.platformRail.hidden).not.toContain('weibo')
})

test('设置里的平台登录可以验证并保存少数派令牌，也能退出登录', async () => {
  const user = userEvent.setup()
  let connected = false
  let savedToken = ''
  server.use(
    http.get('/api/settings', () => HttpResponse.json(settingsFixture())),
    http.get('/api/queue', () => HttpResponse.json(emptyQueue)),
    http.get('/api/platform-logins/sspai', () => HttpResponse.json({ connected })),
    http.put('/api/platform-logins/sspai', async ({ request }) => {
      savedToken = ((await request.json()) as { token: string }).token
      connected = true
      return HttpResponse.json({ connected: true })
    }),
    http.delete('/api/platform-logins/sspai', () => {
      connected = false
      return HttpResponse.json({ connected: false })
    }),
  )
  renderWithProviders(<SettingsPage />)

  expect(await screen.findByRole('heading', { name: '平台登录', level: 2 })).toBeTruthy()
  expect(screen.getByText('未登录')).toBeTruthy()
  await user.click(screen.getByRole('button', { name: '登录…' }))
  const dialog = await screen.findByRole('dialog', { name: '登录少数派' })
  expect(within(dialog).getByText("copy(localStorage.getItem('ssToken'))")).toBeTruthy()
  const writePage = within(dialog).getByRole('link', { name: '打开少数派写稿页' })
  expect(writePage.getAttribute('href')).toBe('https://sspai.com/write')
  expect(writePage.getAttribute('target')).toBe('_blank')
  expect(writePage.getAttribute('rel')).toBe('noreferrer')

  await user.click(within(dialog).getByRole('button', { name: '登录' }))
  expect((await within(dialog).findByRole('alert')).textContent).toBe('请粘贴登录令牌')
  await user.type(within(dialog).getByLabelText('登录令牌'), '  ss-token-123  ')
  await user.click(within(dialog).getByRole('button', { name: '登录' }))
  await waitFor(() => expect(savedToken).toBe('ss-token-123'))
  await waitFor(() => expect(screen.getByText('已登录')).toBeTruthy())
  expect(screen.queryByRole('dialog', { name: '登录少数派' })).toBeNull()

  await user.click(screen.getByRole('button', { name: '退出登录' }))
  await waitFor(() => expect(screen.getByText('未登录')).toBeTruthy())
  expect(screen.getByRole('button', { name: '登录…' })).toBeTruthy()
})
