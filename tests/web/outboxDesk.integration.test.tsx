// @vitest-environment happy-dom
import { screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { http, HttpResponse } from 'msw'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { Route, Routes } from 'react-router'
import { resetRevisionStoreForTests } from '../../web/src/lib/revisionStore.ts'
import { OutboxDesk } from '../../web/src/pages/OutboxDesk.tsx'
import { LINE_OUTLETS, mergeShip, type Ship } from '../../src/core/ship.ts'
import { renderWithProviders } from './helpers/render.tsx'
import { installRasterEnvironment } from './helpers/raster.ts'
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
  ship: Ship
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
    ship: { xiaohongshu: { url: '', stats: null } },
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
        positioning: { text: '' },
        templates: [],
        rules: { text: '' },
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
        ship: patch.ship ? mergeShip(current.ship, patch.ship, LINE_OUTLETS[line], 'test.json') : current.ship,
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

test('筛选后没有稿件时中栏正文区整块留白，新建入口只在左栏页头', async () => {
  server.use(
    http.get('/api/platform-kit/xiaohongshu', () =>
      HttpResponse.json({ positioning: { text: '' }, templates: [], rules: { text: '' } }),
    ),
    http.get('/api/xiaohongshu', () => HttpResponse.json({ items: [], readErrors: [] })),
  )
  renderWithProviders(
    <Routes>
      <Route path="/xiaohongshu/*" element={<OutboxDesk line="xiaohongshu" />} />
    </Routes>,
    { route: '/xiaohongshu/notes' },
  )

  await screen.findByText('还没有稿件')
  const pane = document.querySelector<HTMLElement>('.pane-doc')!
  expect(pane.querySelector('.ship-head')).toBeTruthy()
  expect(pane.querySelector('.pane-doc-body')?.textContent).toBe('')
  expect(within(pane).queryByRole('button', { name: '新建稿件' })).toBeNull()
  expect(within(pane).getByRole('button', { name: '预览' })).toBeTruthy()
  expect(screen.getByRole('button', { name: '新建稿件' })).toBeTruthy()
})

test('平台资料面板没打开时不取资料接口，打开后才请求', async () => {
  let kitCalls = 0
  server.use(
    http.get('/api/xiaohongshu', () => HttpResponse.json({ items: [], readErrors: [] })),
    http.get('/api/platform-kit/xiaohongshu', () => {
      kitCalls += 1
      return HttpResponse.json({ positioning: { text: '' }, templates: [], rules: { text: '' } })
    }),
  )
  const first = renderWithProviders(
    <Routes>
      <Route path="/xiaohongshu/*" element={<OutboxDesk line="xiaohongshu" />} />
    </Routes>,
    { route: '/xiaohongshu/notes' },
  )
  await screen.findByText('还没有稿件')
  expect(kitCalls).toBe(0)
  first.unmount()

  renderWithProviders(
    <Routes>
      <Route path="/xiaohongshu/*" element={<OutboxDesk line="xiaohongshu" />} />
    </Routes>,
    { route: '/xiaohongshu/notes?kit=positioning' },
  )
  await waitFor(() => expect(kitCalls).toBe(1))
})

test('文章稿按标题、封面、正文、摘要、发布信息、发布排，目录同步，统计在底部状态栏', async () => {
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
  const heading = screen.getByRole('heading', { name: '发布信息' })
  const section = heading.closest('section')!
  const ship = document.querySelector('[data-edit="field.ship"]')!
  for (const [before, after] of [[title, cover], [cover, body], [body, summary], [summary, section], [section, ship]] as const) {
    expect(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  }
  expect([...document.querySelectorAll('.pick-outline-item')].map((item) => item.textContent?.trim())).toEqual(['标题', '封面', '摘要', '发布信息', '发布记录'])
  expect(document.querySelector('.body-card-figure .body-stats')?.textContent).toBe('4:3\n1600×1200')
  expect([...section.querySelectorAll('.publish-info-row-label')].map((label) => label.textContent)).toEqual(['标签', '利益声明'])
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
  await waitFor(() => expect(document.querySelector('.preview-topics')?.textContent).toBe('#旧话题 #新话题'))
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
  const topicsRow = document.querySelector('.publish-info-row-topics')!
  expect(document.querySelector('.publish-info-card .publish-info-row-topics')).toBe(topicsRow)
  expect(screen.getByRole('heading', { name: '发布信息' })).toBeTruthy()
  expect(document.querySelector('.publish-info-single')).toBeNull()
  expect(topicsRow.querySelector('.publish-info-row-count')?.textContent).toBe('1 / 5')
  expect(screen.getByRole('button', { name: '复制话题' })).toBeTruthy()
  expect(document.querySelector('.ship-head [data-body-stats]')).toBeNull()
  const statusbar = document.querySelector('.ship-statusbar [data-body-stats]')
  expect(statusbar?.textContent).toContain('4 字')
  expect(statusbar?.textContent).toContain('图片 1')
})

test('发布记录修改进入撤销重做并只提交差异字段', async () => {
  const user = userEvent.setup()
  const api = serveOutbox('xiaohongshu', detailFixture())
  renderLine('xiaohongshu', 'n1')

  const saved = () => waitFor(() => expect(screen.getByRole('button', { name: '已保存' })).toBeTruthy())
  const url = (await screen.findByLabelText('发布链接')) as HTMLInputElement
  await user.type(url, 'https://www.xiaohongshu.com/explore/1')
  await user.tab()
  await waitFor(() => expect(api.current().ship.xiaohongshu?.url).toBe('https://www.xiaohongshu.com/explore/1'))
  expect(api.patches.at(-1)?.ship).toEqual({ xiaohongshu: { url: 'https://www.xiaohongshu.com/explore/1' } })
  await saved()

  const view = screen.getByLabelText('浏览') as HTMLInputElement
  await user.type(view, '120')
  await user.tab()
  await waitFor(() => expect(api.current().ship.xiaohongshu?.stats?.metrics).toEqual({ view: 120 }))
  expect(api.patches.at(-1)?.ship).toMatchObject({
    xiaohongshu: { stats: { metrics: { view: 120 } } },
  })
  await saved()

  const undo = screen.getByRole('button', { name: '撤销', exact: true }) as HTMLButtonElement
  await waitFor(() => expect(undo.disabled).toBe(false))
  await user.click(undo)
  await waitFor(() => expect(api.current().ship.xiaohongshu?.stats).toBeNull(), { timeout: 2500 })
  expect((screen.getByLabelText('浏览') as HTMLInputElement).value).toBe('')
  expect(api.patches.at(-1)?.ship).toEqual({ xiaohongshu: { stats: null } })
  await saved()
  await user.click(undo)
  await waitFor(() => expect(api.current().ship.xiaohongshu?.url).toBe(''), { timeout: 2500 })
  expect(url.value).toBe('')
  await saved()

  const redo = screen.getByRole('button', { name: '重做', exact: true }) as HTMLButtonElement
  await waitFor(() => expect(redo.disabled).toBe(false))
  await user.click(redo)
  await waitFor(() => expect(api.current().ship.xiaohongshu?.url).toBe('https://www.xiaohongshu.com/explore/1'), { timeout: 2500 })
  await saved()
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

function sspaiCopyDoc() {
  return detailFixture({
    id: 's1',
    title: '少数派标题',
    body: '',
    images: [],
    topics: [],
    summary: '',
    tags: [],
    blocks: [
      { type: 'paragraph', text: '正文一段。' },
      { type: 'figure', file: '01-routes.jpg', caption: '第一张图', script: '' },
      { type: 'paragraph', text: '正文二段。' },
      { type: 'figure', file: '02-relations.jpg', caption: '第二张图', script: '' },
      { type: 'figure', file: '01-routes.jpg', caption: '复用第一张图', script: '' },
    ],
    readiness: { ok: true, exportReady: true, items: [{ id: 'title', done: true }, { id: 'body', done: true }] },
  })
}

function serveSspaiCopy({ connected, failOn }: { connected: boolean; failOn?: string }) {
  const uploads: string[] = []
  let failedOnce = false
  server.use(
    http.get('/api/platform-logins/sspai', () => HttpResponse.json({ connected })),
    http.post('/api/platform-logins/sspai/images', async ({ request }) => {
      const body = (await request.json()) as { filename: string; contentType: string; dataBase64: string }
      uploads.push(body.filename)
      if (failOn && body.filename.startsWith(failOn) && !failedOnce) {
        failedOnce = true
        return HttpResponse.json({ error: '少数派配图上传失败，请稍后重试' }, { status: 502 })
      }
      return HttpResponse.json({ url: `https://cdnfile.sspai.com/${uploads.length}-${body.filename}` })
    }),
  )
  return uploads
}

async function clickCopyFull(user: ReturnType<typeof userEvent.setup>) {
  const button = await screen.findByRole('button', { name: '复制全文' })
  await waitFor(() => expect((button as HTMLButtonElement).disabled).toBe(false))
  await user.click(button)
  return button
}

test('未连接少数派时复制全文直接保留占位版，不弹确认也不上传', async () => {
  const user = userEvent.setup()
  const env = installRasterEnvironment()
  const uploads = serveSspaiCopy({ connected: false })
  serveOutbox('sspai', sspaiCopyDoc())
  try {
    renderLine('sspai', 's1')
    await clickCopyFull(user)
    await waitFor(() => expect(env.copied()).toContain('【配图，粘贴后在此处上传】'))
    expect(env.copied().match(/【配图，粘贴后在此处上传】/g)).toHaveLength(3)
    expect(screen.queryByRole('dialog', { name: '传输配图并复制全文' })).toBeNull()
    expect(uploads).toHaveLength(0)
  } finally {
    env.restore()
  }
})

test('少数派复制全文先确认，取消不上传，失败后重试只补未成功的图片并复制带 CDN 地址的 Markdown', async () => {
  const user = userEvent.setup()
  const env = installRasterEnvironment()
  const uploads = serveSspaiCopy({ connected: true, failOn: '02-relations.jpg' })
  serveOutbox('sspai', sspaiCopyDoc())
  try {
    renderLine('sspai', 's1')
    const copyButton = await clickCopyFull(user)
    const confirm = await screen.findByRole('dialog', { name: '传输配图并复制全文' })
    expect(confirm.textContent).toContain('将把 2 张配图先传到少数派')
    await user.click(within(confirm).getByRole('button', { name: '取消' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '传输配图并复制全文' })).toBeNull())
    expect(env.copied()).toBe('')
    expect(uploads).toHaveLength(0)

    await user.click(copyButton)
    const confirmAgain = await screen.findByRole('dialog', { name: '传输配图并复制全文' })
    await user.click(within(confirmAgain).getByRole('button', { name: '开始传输' }))
    const errorDialog = await screen.findByRole('dialog', { name: '传输未完成' }, { timeout: 5000 })
    expect(errorDialog.textContent).toContain('少数派配图上传失败，请稍后重试')
    expect(uploads).toEqual(['01-routes.jpg', '02-relations.jpg'])

    await user.click(within(errorDialog).getByRole('button', { name: '重试' }))
    const done = await screen.findByRole('dialog', { name: '传输完成' }, { timeout: 5000 })
    expect(done.textContent).toContain('已上传 2 张配图')
    expect(uploads).toEqual(['01-routes.jpg', '02-relations.jpg', '02-relations.jpg'])
    const copied = env.copied()
    expect(copied.match(/!\[\]\(https:\/\/cdnfile\.sspai\.com\//g)).toHaveLength(3)
    expect(copied).toContain('https://cdnfile.sspai.com/1-01-routes.jpg')
    expect(copied).toContain('https://cdnfile.sspai.com/3-02-relations.jpg')
    expect(copied).toContain('第一张图')
    expect(copied).toContain('第二张图')
    expect(copied).toContain('复用第一张图')
    expect(copied).not.toContain('【配图，粘贴后在此处上传】')
    await user.click(within(done).getByRole('button', { name: '完成' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '传输完成' })).toBeNull())
  } finally {
    env.restore()
  }
})

test('少数派配图上传失败时可以关闭弹窗并复制占位版', async () => {
  const user = userEvent.setup()
  const env = installRasterEnvironment()
  serveSspaiCopy({ connected: true, failOn: '01-routes.jpg' })
  serveOutbox('sspai', sspaiCopyDoc())
  try {
    renderLine('sspai', 's1')
    await clickCopyFull(user)
    const confirm = await screen.findByRole('dialog', { name: '传输配图并复制全文' })
    await user.click(within(confirm).getByRole('button', { name: '开始传输' }))
    const errorDialog = await screen.findByRole('dialog', { name: '传输未完成' }, { timeout: 5000 })
    await user.click(within(errorDialog).getByRole('button', { name: '复制占位版' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '传输未完成' })).toBeNull())
    expect(env.copied().match(/【配图，粘贴后在此处上传】/g)).toHaveLength(3)
    expect(env.copied()).not.toContain('cdnfile.sspai.com')
  } finally {
    env.restore()
  }
})

test('少数派配图全部上传但复制失败时提示配图已上传，重试只重新复制全文', async () => {
  const user = userEvent.setup()
  const env = installRasterEnvironment()
  const uploads = serveSspaiCopy({ connected: true })
  serveOutbox('sspai', sspaiCopyDoc())
  try {
    renderLine('sspai', 's1')
    await clickCopyFull(user)
    const confirm = await screen.findByRole('dialog', { name: '传输配图并复制全文' })
    env.failNextCopy()
    await user.click(within(confirm).getByRole('button', { name: '开始传输' }))
    const errorDialog = await screen.findByRole('dialog', { name: '传输未完成' }, { timeout: 5000 })
    expect(errorDialog.textContent).toContain('剪贴板权限被拒绝')
    expect(errorDialog.textContent).toContain('配图已上传，全文尚未复制到剪贴板')
    expect(errorDialog.textContent).not.toContain('配图没有全部上传')
    expect(uploads).toEqual(['01-routes.jpg', '02-relations.jpg'])

    await user.click(within(errorDialog).getByRole('button', { name: '重试' }))
    const done = await screen.findByRole('dialog', { name: '传输完成' }, { timeout: 5000 })
    expect(done.textContent).toContain('已上传 2 张配图')
    expect(uploads).toHaveLength(2)
    expect(env.copied().match(/!\[\]\(https:\/\/cdnfile\.sspai\.com\//g)).toHaveLength(3)
  } finally {
    env.restore()
  }
})
