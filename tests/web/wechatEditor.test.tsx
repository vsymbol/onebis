// @vitest-environment happy-dom
import { http, HttpResponse } from 'msw'
import { screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, expect, test } from 'vitest'
import type { ArticleDetail, ArticlePatch } from '../../web/src/lib/http.ts'
import { loadArticle, patchArticle, setArticleStage } from '../../web/src/lib/http.ts'
import { readPending, resetRevisionStoreForTests } from '../../web/src/lib/revisionStore.ts'
import { LINE_OUTLETS, mergeShip } from '../../src/core/ship.ts'
import { WechatEditor } from '../../web/src/editor/WechatEditor.tsx'
import { server } from './helpers/server.ts'
import { renderWithProviders } from './helpers/render.tsx'

const DOC_KEY = 'wechat:art-1'

type PendingShot = {
  title: string
  digest: string
  sourceUrl: string
  blocks: Array<{ type: string; text?: string }>
}

function articleFixture(overrides: Partial<ArticleDetail> = {}): ArticleDetail {
  return {
    id: 'art-1',
    title: '原标题',
    stage: 'draft',
    contentType: 'article',
    revision: 'rev-1',
    publishedBehind: false,
    updatedAt: '2026-12-23T00:00:00.000Z',
    publishedAt: null,
    ship: {},
    kind: 'article',
    publishedRevision: null,
    file: 'articles/art-1/article.md',
    html: '',
    pasteHtml: '',
    figures: [],
    cover: null,
    digest: '原摘要',
    sourceUrl: '',
    blocks: [{ type: 'paragraph', text: '原正文' }],
    watermark: false,
    readiness: {
      ok: true,
      exportReady: true,
      items: [{ id: 'title', done: true }, { id: 'body', done: true }],
    },
    artifacts: [],
    generated: [],
    ...overrides,
  }
}

function editor(article: ArticleDetail) {
  return (
    <WechatEditor
      article={article}
      busy={false}
      previewOpen={false}
      onTogglePreview={() => {}}
      onPatch={(patch) => patchArticle(article.id, patch)}
      onStage={(stage, expectedRevision) => setArticleStage(article.id, stage, expectedRevision)}
      onReload={() => loadArticle(article.id)}
      renderList={(outline) => outline ?? null}
      frame={{ spine: null, kitList: null, kitStage: null }}
    />
  )
}

function applyPatch(current: ArticleDetail, patch: ArticlePatch, revision: string): ArticleDetail {
  const blocks = patch.blocks
    ? patch.blocks
    : patch.blockEdit
      ? current.blocks.map((block, index) => (index === patch.blockEdit!.index ? patch.blockEdit!.block : block))
      : current.blocks
  return {
    ...current,
    title: patch.title ?? current.title,
    digest: patch.digest ?? current.digest,
    sourceUrl: patch.sourceUrl ?? current.sourceUrl,
    cover: patch.cover !== undefined ? patch.cover : current.cover,
    ship: patch.ship ? mergeShip(current.ship, patch.ship, LINE_OUTLETS.wechat, 'test.json') : current.ship,
    blocks,
    revision,
    updatedAt: new Date(Date.parse(current.updatedAt) + 1000).toISOString(),
  }
}

function serveArticle(initial: ArticleDetail) {
  let current = initial
  let seq = Number(initial.revision.replace(/^rev-/, '')) || 1
  const patches: ArticlePatch[] = []
  const patchHandler = http.patch('/api/articles/:id', async ({ request }) => {
    const patch = (await request.json()) as ArticlePatch
    patches.push(patch)
    if (patch.expectedRevision !== current.revision) {
      return HttpResponse.json({ error: 'conflict', revision: current.revision }, { status: 409 })
    }
    current = applyPatch(current, patch, `rev-${(seq += 1)}`)
    return HttpResponse.json(current)
  })
  const readHandler = http.get('/api/articles/:id', () => HttpResponse.json(current))
  server.use(patchHandler, readHandler)
  return {
    patches,
    current: () => current,
    setCurrent(next: ArticleDetail) {
      current = next
      seq = Number(next.revision.replace(/^rev-/, '')) || seq
    },
  }
}

const bodyField = () => screen.findByLabelText('段落') as Promise<HTMLTextAreaElement>

function pendingBody(): string {
  const pending = readPending<PendingShot>(DOC_KEY)
  const block = pending?.snapshot.blocks[0]
  return block && 'text' in block ? (block.text ?? '') : ''
}

async function editAndLeavePending(user: ReturnType<typeof userEvent.setup>, article: ArticleDetail, text: string) {
  const view = renderWithProviders(editor(article))
  const body = await bodyField()
  await user.clear(body)
  await user.type(body, text)
  await waitFor(() => expect(pendingBody()).toBe(text), { timeout: 1000 })
  view.unmount()
}

beforeEach(() => {
  resetRevisionStoreForTests()
})

afterEach(() => {
  resetRevisionStoreForTests()
})

test('公众号按标题、封面、正文、摘要、原文链接、发布记录排，字数统计沉到底部状态栏', async () => {
  renderWithProviders(editor(articleFixture()))

  const title = (await screen.findByLabelText('标题')) as HTMLElement
  const body = await bodyField()
  const digest = screen.getByLabelText('摘要')
  const cover = document.querySelector('[data-edit="head.cover"]')!
  expect(cover.closest('.body-card')?.querySelector('.body-stats')?.textContent).toBe('2.35:1\n900×383')
  expect((cover.closest('.image-field') as HTMLElement).style.getPropertyValue('--image-ratio')).toBe('2.35 / 1')
  const source = screen.getByLabelText('原文链接')
  const sourceRow = source.closest('.publish-info-row')
  expect(sourceRow?.querySelector('.publish-info-row-label')?.textContent).toBe('原文链接')
  expect(screen.getByRole('heading', { name: '发布信息' }).closest('section')?.querySelector('.publish-info-card')).toBeTruthy()
  expect(screen.getByRole('heading', { name: '发布信息' }).closest('section')?.getAttribute('data-edit')).toBe('field.meta')
  expect(document.querySelector('.publish-info-single')).toBeNull()
  const ship = document.querySelector('[data-edit="field.ship"]')!
  for (const [before, after] of [[title, cover], [cover, body], [body, digest], [digest, source], [source, ship]] as const) {
    expect(before.compareDocumentPosition(after) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  }

  const head = document.querySelector('.ship-head')!
  expect(head.querySelector('[data-body-stats]')).toBeNull()
  const statusbar = document.querySelector('.ship-statusbar')!
  expect(statusbar.querySelector('[data-body-stats]')?.textContent).toContain('3 字')
  expect(statusbar.querySelector('[data-body-stats]')?.textContent).toContain('约 1 分钟')
})

test('发布记录和公众号封面进入同一条撤销重做序列并自动保存', async () => {
  const user = userEvent.setup()
  const article = articleFixture({ cover: { art: 'cover.png' }, ship: { wechat: { url: '', stats: null } } })
  const api = serveArticle(article)
  server.use(http.post('/api/media/wechat/art-1/image', () =>
    HttpResponse.json({ file: 'cover-undo.png', path: 'assets/cover-undo.png', size: 4 }),
  ))
  renderWithProviders(editor(article))
  const saved = () => waitFor(() => expect(screen.getByRole('button', { name: '已保存' })).toBeTruthy())

  const url = (await screen.findByLabelText('发布链接')) as HTMLInputElement
  await user.type(url, 'https://mp.weixin.qq.com/s/undo')
  await user.tab()
  await waitFor(() => expect(api.current().ship.wechat?.url).toBe('https://mp.weixin.qq.com/s/undo'))
  expect(api.patches.at(-1)?.ship).toEqual({ wechat: { url: 'https://mp.weixin.qq.com/s/undo' } })
  await saved()

  const read = screen.getByLabelText('阅读') as HTMLInputElement
  await user.type(read, '120')
  await user.tab()
  await waitFor(() => expect(api.current().ship.wechat?.stats?.metrics).toEqual({ read: 120 }))
  await saved()

  const undo = screen.getByRole('button', { name: '撤销', exact: true }) as HTMLButtonElement
  await waitFor(() => expect(undo.disabled).toBe(false))
  await user.click(undo)
  await waitFor(() => expect(api.current().ship.wechat?.stats).toBeNull())
  expect((screen.getByLabelText('阅读') as HTMLInputElement).value).toBe('')
  await saved()
  await user.click(undo)
  await waitFor(() => expect(api.current().ship.wechat?.url).toBe(''))
  expect(url.value).toBe('')
  await saved()

  const redo = screen.getByRole('button', { name: '重做', exact: true }) as HTMLButtonElement
  await waitFor(() => expect(redo.disabled).toBe(false))
  await user.click(redo)
  await waitFor(() => expect(api.current().ship.wechat?.url).toBe('https://mp.weixin.qq.com/s/undo'))
  await saved()

  const coverInput = document.querySelector('.image-actions input[type="file"]') as HTMLInputElement
  await user.upload(coverInput, new File([new Uint8Array([137, 80, 78, 71])], 'cover-undo.png', { type: 'image/png' }))
  await waitFor(() => expect(api.current().cover).toEqual({ art: 'cover-undo.png' }))
  await waitFor(() => expect(document.querySelector('[data-edit="head.cover"]')?.getAttribute('src')).toContain('/cover-undo.png'))
  await saved()
  await waitFor(() => expect(undo.disabled).toBe(false))
  await user.click(undo)
  await waitFor(() => expect(api.current().cover).toEqual({ art: 'cover.png' }))
  await waitFor(() => expect(document.querySelector('[data-edit="head.cover"]')?.getAttribute('src')).toContain('/cover.png'))
  await saved()
})

test('编辑正文后自动保存到服务端，并留下本地版本', async () => {
  const user = userEvent.setup()
  const article = articleFixture()
  const api = serveArticle(article)
  renderWithProviders(editor(article))

  const body = await bodyField()
  await user.clear(body)
  await user.type(body, '新正文')

  await waitFor(() => expect(api.patches).toHaveLength(1), { timeout: 2500 })
  expect(api.patches[0]).toMatchObject({
    expectedRevision: 'rev-1',
    blockEdit: { index: 0, block: { type: 'paragraph', text: '新正文' } },
  })
  await waitFor(() => expect(screen.getByRole('button', { name: '已保存' })).toBeTruthy())
  expect(body.value).toBe('新正文')

  await user.click(screen.getByRole('button', { name: '版本' }))
  expect(screen.getByRole('region', { name: '查看保存在本机的版本' })).toBeTruthy()
  expect(document.querySelectorAll('.revision-version-item')).toHaveLength(1)
})

test('自动保存前刷新：重新打开给出本地草稿提示，恢复后继续保存', async () => {
  const user = userEvent.setup()
  const article = articleFixture()
  const api = serveArticle(article)

  await editAndLeavePending(user, article, '未保存的新正文')
  expect(api.patches).toHaveLength(0)

  renderWithProviders(editor(article))
  const banner = await screen.findByText(/本机在 .* 留有一份未保存内容，请先对比差异/)
  expect(banner).toBeTruthy()
  expect((await bodyField()).value).toBe('原正文')

  await user.click(screen.getByRole('button', { name: '恢复' }))
  await waitFor(() => expect((screen.getByLabelText('段落') as HTMLTextAreaElement).value).toBe('未保存的新正文'))
  await waitFor(() => expect(api.patches).toHaveLength(1), { timeout: 2500 })
  expect(api.patches[0]).toMatchObject({
    expectedRevision: 'rev-1',
    blockEdit: { index: 0, block: { type: 'paragraph', text: '未保存的新正文' } },
  })
})

test('保存失败给出提示且不丢当前稿，重试后保存成功', async () => {
  const user = userEvent.setup()
  const article = articleFixture()
  let current = article
  let attempts = 0
  const patches: ArticlePatch[] = []
  server.use(
    http.patch('/api/articles/:id', async ({ request }) => {
      const patch = (await request.json()) as ArticlePatch
      patches.push(patch)
      attempts += 1
      if (attempts === 1) return HttpResponse.json({ error: '服务暂时不可用' }, { status: 500 })
      current = applyPatch(current, patch, 'rev-2')
      return HttpResponse.json(current)
    }),
  )
  renderWithProviders(editor(article))

  const body = await bodyField()
  await user.clear(body)
  await user.type(body, '失败后仍在')
  await user.keyboard('{Control>}s{/Control}')

  await waitFor(() => expect(document.querySelector('.ship-save-wrap [role="status"]')?.textContent).toBe('保存失败 · 服务暂时不可用'))
  expect(body.value).toBe('失败后仍在')

  await user.click(screen.getByRole('button', { name: '重试' }))
  await waitFor(() => expect(patches).toHaveLength(2))
  expect(patches[1]).toMatchObject({ expectedRevision: 'rev-1' })
  await waitFor(() => expect(screen.getByRole('button', { name: '已保存' })).toBeTruthy())
  expect(body.value).toBe('失败后仍在')
  expect(document.querySelector('.ship-save-wrap [role="status"]')?.textContent).not.toContain('保存失败')
})

test('并发保存串行送出：第二稿带上新修订且不覆盖最新正文', async () => {
  const user = userEvent.setup()
  const article = articleFixture()
  let current = article
  let calls = 0
  let releaseFirst!: () => void
  const firstResponse = new Promise<void>((resolve) => {
    releaseFirst = resolve
  })
  const patches: ArticlePatch[] = []
  server.use(
    http.patch('/api/articles/:id', async ({ request }) => {
      const patch = (await request.json()) as ArticlePatch
      patches.push(patch)
      calls += 1
      if (calls === 1) await firstResponse
      if (patch.expectedRevision !== current.revision) {
        return HttpResponse.json({ error: 'conflict', revision: current.revision }, { status: 409 })
      }
      current = applyPatch(current, patch, `rev-${calls + 1}`)
      return HttpResponse.json(current)
    }),
  )
  renderWithProviders(editor(article))

  const body = await bodyField()
  await user.clear(body)
  await user.type(body, '第一版')
  await user.keyboard('{Control>}s{/Control}')
  await waitFor(() => expect(patches).toHaveLength(1))

  await user.type(body, '，第二版')
  await user.keyboard('{Control>}s{/Control}')
  expect(patches).toHaveLength(1)

  releaseFirst()
  await waitFor(() => expect(patches).toHaveLength(2))
  expect(patches[1]).toMatchObject({
    expectedRevision: 'rev-2',
    blockEdit: { index: 0, block: { type: 'paragraph', text: '第一版，第二版' } },
  })
  await waitFor(() => expect(screen.getByRole('button', { name: '已保存' })).toBeTruthy())
  expect(body.value).toBe('第一版，第二版')
})

test('远端已更新时提示冲突，可查看差异并保留当前编辑', async () => {
  const user = userEvent.setup()
  const article = articleFixture()
  const api = serveArticle(article)
  renderWithProviders(editor(article))

  api.setCurrent(articleFixture({ revision: 'rev-2', blocks: [{ type: 'paragraph', text: '远端新稿' }] }))
  const body = await bodyField()
  await user.clear(body)
  await user.type(body, '我的新稿')
  await user.keyboard('{Control>}s{/Control}')

  await user.click(await screen.findByRole('button', { name: '这篇稿件已在其他地方更新' }))
  const dialog = await screen.findByRole('dialog', { name: '保存状态' })
  expect(dialog.textContent).toContain('比较两个版本后，选择载入更新内容，或保留当前编辑')

  await user.click(screen.getByRole('button', { name: '查看差异' }))
  expect(dialog.textContent).toContain('当前稿件')
  expect(dialog.textContent).toContain('更新后的稿件')
  const diff = dialog.querySelector('.ship-save-diff')
  expect(diff?.textContent).toContain('远端')
  expect(diff?.textContent).toContain('我的')

  await user.click(screen.getByRole('button', { name: '保留我的内容' }))
  await waitFor(() => expect(api.patches).toHaveLength(2))
  expect(api.patches[1]).toMatchObject({
    expectedRevision: 'rev-2',
    blocks: [{ type: 'paragraph', text: '我的新稿' }],
  })
  await waitFor(() => expect(screen.getByRole('button', { name: '已保存' })).toBeTruthy())
  expect(screen.queryByRole('button', { name: '这篇稿件已在其他地方更新' })).toBeNull()
  expect(body.value).toBe('我的新稿')
})

test('本地草稿与服务端稿冲突：继续写会把旧草稿收进版本列表', async () => {
  const user = userEvent.setup()
  const article = articleFixture()
  const api = serveArticle(article)

  await editAndLeavePending(user, article, '本机旧稿')
  api.setCurrent(articleFixture({ revision: 'rev-2', blocks: [{ type: 'paragraph', text: '服务端新稿' }] }))
  server.use(http.patch('/api/articles/:id', () => HttpResponse.json({ error: '保存失败' }, { status: 500 })))

  renderWithProviders(editor(api.current()))
  await screen.findByText(/此后稿件又有修改/)
  const body = await bodyField()
  expect(body.value).toBe('服务端新稿')

  await user.clear(body)
  await user.type(body, '接着服务端写')
  await waitFor(() => expect(screen.queryByText(/此后稿件又有修改/)).toBeNull(), { timeout: 1000 })
  await waitFor(() => expect(pendingBody()).toBe('接着服务端写'), { timeout: 1000 })

  await user.click(screen.getByRole('button', { name: '版本' }))
  const rows = document.querySelectorAll('.revision-version-item')
  expect(rows).toHaveLength(1)
  await user.click(rows[0]!.querySelector<HTMLButtonElement>('.revision-version-hit')!)
  expect(rows[0]!.querySelector('.revision-version-detail')?.textContent).toContain('本机旧稿')
})

test('本地草稿与服务端稿冲突：丢弃本地草稿后保留服务端当前稿', async () => {
  const user = userEvent.setup()
  const article = articleFixture()
  const api = serveArticle(article)

  await editAndLeavePending(user, article, '本机旧稿')
  api.setCurrent(articleFixture({ revision: 'rev-2', blocks: [{ type: 'paragraph', text: '服务端新稿' }] }))

  renderWithProviders(editor(api.current()))
  await screen.findByText(/此后稿件又有修改/)
  const body = await bodyField()
  expect(body.value).toBe('服务端新稿')

  await user.click(screen.getByRole('button', { name: '丢弃' }))
  await waitFor(() => expect(screen.queryByText(/此后稿件又有修改/)).toBeNull())
  expect(readPending(DOC_KEY)).toBeNull()
  expect(body.value).toBe('服务端新稿')
})
