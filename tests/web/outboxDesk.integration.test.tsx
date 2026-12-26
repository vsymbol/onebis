// @vitest-environment happy-dom
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { Route, Routes } from 'react-router'
import { resetRevisionStoreForTests } from '../../web/src/lib/revisionStore.ts'
import { OutboxDesk } from '../../web/src/pages/OutboxDesk.tsx'
import { renderWithProviders } from './helpers/render.tsx'
import { server } from './helpers/server.ts'

type Doc = Record<string, unknown> & {
  id: string
  title: string
  body: string
  topics: string[]
  images: string[]
  imageNotes?: string[]
  coverNote?: string
  segments: Array<{ type: string; text?: string; topic?: string; file?: string; note?: string }>
  blocks?: Array<Record<string, unknown>>
  revision: string
  updatedAt: string
}

function detailFixture(overrides: Partial<Doc> = {}): Doc {
  return {
    id: 'n1',
    title: '旧标题',
    stage: 'review',
    revision: 'rev-1',
    publishedBehind: false,
    publishedAt: null,
    ship: { xiaohongshu: { publishedAt: null, url: '', stats: '' } },
    generated: [],
    updatedAt: '2026-12-23T00:00:00.000Z',
    body: '旧正文。',
    images: ['cover.png'],
    imageNotes: [''],
    coverNote: '',
    topics: ['旧话题'],
    segments: [],
    node: '',
    category: '',
    tags: [],
    summary: '',
    coverFile: '',
    declaration: 'none',
    websiteUrl: '',
    price: '',
    readiness: {
      ok: true,
      exportReady: true,
      items: [
        { id: 'title', done: true },
        { id: 'body', done: true },
        { id: 'images', done: true },
      ],
    },
    artifacts: [],
    ...overrides,
  }
}

function serveOutbox(line: 'xiaohongshu' | 'jike' | 'sspai', initial: Doc) {
  let current = initial
  let seq = 1
  const patches: Array<Record<string, unknown>> = []
  const checks: string[] = []
  const base = `/api/${line}/${initial.id}`
  server.use(
    http.get(`/api/platform-kit/${line}`, () =>
      HttpResponse.json({
        positioning: { base: null, aims: [], layers: [], text: '' },
        templates: [],
        standards: [],
        standardSkills: [],
      }),
    ),
    http.get(`/api/${line}`, () =>
      HttpResponse.json({
        items: [
          {
            id: current.id,
            title: current.title,
            stage: current.stage,
            revision: current.revision,
            publishedAt: current.publishedAt,
            ship: current.ship,
            generated: current.generated,
            updatedAt: current.updatedAt,
          },
        ],
        readErrors: [],
      }),
    ),
    http.get(`${base}/readiness`, () => {
      checks.push(current.revision)
      return HttpResponse.json(current.readiness)
    }),
    http.get(base, () => HttpResponse.json(current)),
    http.patch(base, async ({ request }) => {
      const patch = (await request.json()) as Record<string, unknown>
      patches.push(patch)
      seq += 1
      current = {
        ...current,
        ...patch,
        revision: `rev-${seq}`,
        updatedAt: new Date(Date.parse(current.updatedAt) + 1000).toISOString(),
      }
      return HttpResponse.json(current)
    }),
  )
  return { patches, checks, current: () => current }
}

function renderLine(line: 'xiaohongshu' | 'jike' | 'sspai', id: string) {
  const segment = line === 'jike' ? 'posts' : line === 'sspai' ? 'articles' : 'notes'
  return renderWithProviders(
    <Routes>
      <Route path={`/${line}/*`} element={<OutboxDesk line={line} />} />
    </Routes>,
    { route: `/${line}/${segment}/${id}` },
  )
}

beforeEach(() => {
  resetRevisionStoreForTests()
})

afterEach(() => {
  resetRevisionStoreForTests()
})

test('文章稿按标题、正文、摘要、封面、发布设置、发布排，统计在底部状态栏', async () => {
  const user = userEvent.setup()
  const api = serveOutbox(
    'sspai',
    detailFixture({
      id: 's1',
      title: '少数派标题',
      body: '',
      blocks: [{ type: 'paragraph', text: '正文一段。' }],
      summary: '旧摘要',
      tags: ['旧标签'],
      declaration: 'none',
      images: [],
      topics: [],
      readiness: { ok: true, exportReady: true, items: [{ id: 'title', done: true }, { id: 'body', done: true }] },
    }),
  )
  renderLine('sspai', 's1')

  const title = (await screen.findByLabelText('标题')) as HTMLElement
  const body = screen.getByLabelText('段落')
  const summary = screen.getByLabelText('摘要')
  const cover = document.querySelector('[data-edit="head.cover"]')!
  const heading = screen.getByRole('heading', { name: '发布设置' })
  const section = heading.closest('section')!
  const ship = document.querySelector('[data-edit="field.ship"]')!
  for (const [before, after] of [[title, body], [body, summary], [summary, cover], [cover, section], [section, ship]] as const) {
    expect(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  }
  expect([...section.querySelectorAll('.publish-setting-label')].map((label) => label.textContent)).toEqual(['标签', '利益声明'])
  expect(document.querySelector('select')).toBeNull()
  expect(document.querySelector('.ship-head [data-body-stats]')).toBeNull()
  expect(document.querySelector('.ship-statusbar [data-body-stats]')?.textContent).toContain('5 字')

  const statusbarBefore = document.querySelector('.ship-statusbar [data-body-stats]')?.textContent
  await user.click(screen.getByRole('combobox', { name: '利益声明' }))
  await user.click(await screen.findByRole('option', { name: '存在直接利益关系' }))
  await user.keyboard('{Control>}s{/Control}')
  await waitFor(() => expect(api.current().declaration).toBe('direct-interest'))
  expect(api.patches.at(-1)).toMatchObject({ declaration: 'direct-interest' })
  expect(document.querySelector('.ship-statusbar [data-body-stats]')?.textContent).toBe(statusbarBefore)
})

test('出箱稿件台加载稿件，编辑标题正文与话题后保存并同步列表', async () => {
  const user = userEvent.setup()
  const api = serveOutbox('xiaohongshu', detailFixture())
  renderLine('xiaohongshu', 'n1')

  const title = (await screen.findByLabelText('标题')) as HTMLTextAreaElement
  expect(title.value).toBe('旧标题')
  const body = (await screen.findByLabelText('正文')) as HTMLTextAreaElement
  expect(body.value).toBe('旧正文。')

  await user.clear(title)
  await user.type(title, '新标题')
  await user.clear(body)
  await user.type(body, '新正文。')
  const topics = screen.getByLabelText('话题')
  await user.type(topics, '新话题{Enter}')

  await user.keyboard('{Control>}s{/Control}')
  await waitFor(() => {
    expect(api.current().title).toBe('新标题')
    expect(api.current().body).toBe('新正文。')
    expect(api.current().topics).toEqual(['旧话题', '新话题'])
  })
  expect(api.patches.length).toBeGreaterThanOrEqual(1)
  for (let i = 1; i < api.patches.length; i += 1) {
    expect(api.patches[i]?.expectedRevision).toBe(`rev-${i + 1}`)
  }
  await waitFor(() => expect(api.checks.at(-1)).toBe(api.current().revision))
  expect(screen.getByText('#新话题')).toBeTruthy()
  expect(within(screen.getByRole('list', { name: '笔记' })).getByText('新标题')).toBeTruthy()

  const beforeRemove = api.patches.length
  await user.click(screen.getByRole('button', { name: '删除话题 旧话题' }))
  await user.keyboard('{Control>}s{/Control}')
  await waitFor(() => expect(api.current().topics).toEqual(['新话题']))
  expect(api.patches.length).toBe(beforeRemove + 1)
  expect(api.patches.at(-1)).toMatchObject({
    expectedRevision: `rev-${beforeRemove + 1}`,
    topics: ['新话题'],
  })
  expect(screen.queryByText('#旧话题')).toBeNull()

  const order = ['field.images', 'head.title', 'field.body', 'field.topics', 'field.ship']
  const nodes = order.map((anchor) => document.querySelector(`[data-edit="${anchor}"]`)!)
  for (let i = 0; i < nodes.length - 1; i += 1) {
    expect(nodes[i]!.compareDocumentPosition(nodes[i + 1]!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  }
  expect(document.querySelectorAll('.body-card')).toHaveLength(3)
  const topicsRow = document.querySelector('.publish-setting-topics')!
  expect(topicsRow.querySelector('.publish-setting-count')?.textContent).toBe('1 / 5')
  expect(screen.getByRole('button', { name: '复制话题' })).toBeTruthy()
  expect(document.querySelector('.ship-head [data-body-stats]')).toBeNull()
  const statusbar = document.querySelector('.ship-statusbar [data-body-stats]')
  expect(statusbar?.textContent).toContain('4 字')
  expect(statusbar?.textContent).toContain('图片 1')
})

test('图片稿编辑生图说明并删除配图，只提交对应字段并同步说明', async () => {
  const user = userEvent.setup()
  const api = serveOutbox(
    'xiaohongshu',
    detailFixture({ id: 'n2', images: ['cover.png', '02.png'], imageNotes: ['旧说明', ''] }),
  )
  renderLine('xiaohongshu', 'n2')

  const row = await screen.findByRole('button', { name: /^生图说明/ })
  expect(row.textContent).toContain('封面 · 1 行')
  await user.click(row)
  const input = screen.getByLabelText('生图说明') as HTMLTextAreaElement
  expect(input.value).toBe('旧说明')
  await user.clear(input)
  await user.type(input, '新说明')
  await user.tab()
  await waitFor(() => expect(api.current().imageNotes).toEqual(['新说明', '']))
  expect(api.patches.at(-1)).toMatchObject({ imageNotes: ['新说明', ''] })
  expect(api.patches.at(-1)).not.toHaveProperty('images')

  await user.click(screen.getAllByRole('button', { name: '删除', exact: true })[0]!)
  await waitFor(() => expect(api.current().images).toEqual(['02.png']))
  expect(api.current().imageNotes).toEqual([''])
  expect(api.patches.at(-1)).toMatchObject({ images: ['02.png'], imageNotes: [''] })
})

test('即刻稿件台用片段编辑器添加、排序和删除内容片段后保存', async () => {
  const user = userEvent.setup()
  const api = serveOutbox(
    'jike',
    detailFixture({
      id: 'j1',
      title: '管理名',
      body: '片段一',
      segments: [{ type: 'text', text: '片段一' }],
      topics: [],
      images: [],
      readiness: { ok: true, exportReady: true, items: [{ id: 'body', done: true }] },
    }),
  )
  renderLine('jike', 'j1')

  const first = (await screen.findByLabelText('文字 1')) as HTMLTextAreaElement
  expect(first.value).toBe('片段一')
  await user.click(screen.getByRole('button', { name: '添加文字' }))
  const second = (await screen.findByLabelText('文字 2')) as HTMLTextAreaElement
  await user.type(second, '补一句')
  await user.keyboard('{Control>}s{/Control}')
  await waitFor(() =>
    expect(api.current().segments).toEqual([
      { type: 'text', text: '片段一' },
      { type: 'text', text: '补一句' },
    ]),
  )

  const upButtons = screen.getAllByRole('button', { name: '上移内容片段' })
  await user.click(upButtons[1]!)
  await user.keyboard('{Control>}s{/Control}')
  await waitFor(() =>
    expect(api.current().segments).toEqual([
      { type: 'text', text: '补一句' },
      { type: 'text', text: '片段一' },
    ]),
  )

  await user.click(screen.getByRole('button', { name: '添加话题' }))
  const topic = screen.getByLabelText('话题 3')
  await user.type(topic, '随笔')
  await user.tab()
  await waitFor(() =>
    expect(api.current().segments).toEqual([
      { type: 'text', text: '补一句' },
      { type: 'text', text: '片段一' },
      { type: 'topic', topic: '随笔' },
    ]),
  )

  const removeButtons = screen.getAllByRole('button', { name: '删除内容片段' })
  await user.click(removeButtons[2]!)
  await user.keyboard('{Control>}s{/Control}')
  await waitFor(() =>
    expect(api.current().segments).toEqual([
      { type: 'text', text: '补一句' },
      { type: 'text', text: '片段一' },
    ]),
  )
})
