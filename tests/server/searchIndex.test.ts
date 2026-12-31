import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { expect, test } from 'vitest'
import { createItem, saveItem } from '../../src/channels/service.ts'
import { emitStudioEvent } from '../../src/core/events.ts'
import { itemDir } from '../../src/core/itemStore.ts'
import { startContentWatch, stopContentWatch } from '../../src/core/watch.ts'
import { CONTENT_ROOT, STUDIO_PACKAGE_ROOT } from '../../src/paths.ts'
import { handleApi } from '../../src/server/api.ts'
import { createStagedArticle } from '../stagedArticle.ts'

type SearchPayload = {
  query: string
  total: number
  items: { collection: string; id: string; title: string; href: string; hits: { field: string; snippet: string }[] }[]
}

function api(pathname: string, req?: { method?: string; body?: string }) {
  return handleApi(new URL(pathname, 'http://127.0.0.1'), req)
}

function search(query: string): SearchPayload {
  const response = api(`/api/search?q=${encodeURIComponent(query)}`)
  expect(response?.status).toBe(200)
  return JSON.parse(response?.body ?? '{}') as SearchPayload
}

function deletePiece(channel: string, id: string, required = true) {
  if (!existsSync(itemDir(channel, id))) {
    if (required) throw new Error(`稿件不存在，无法删除：${channel}/${id}`)
    return
  }
  const route = channel === 'wechat' ? `/api/articles/${encodeURIComponent(id)}` : `/api/${channel}/${encodeURIComponent(id)}`
  const status = api(route, { method: 'DELETE' })?.status
  if (required) expect(status).toBe(200)
}

async function waitFor(searchQuery: string, predicate: (payload: SearchPayload) => boolean): Promise<SearchPayload> {
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const payload = search(searchQuery)
    if (predicate(payload)) return payload
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  return search(searchQuery)
}

test('跨稿搜索覆盖三类稿件，索引落在内容根 .onebis 下', async () => {
  const article = createStagedArticle('_studio-search-index')
  const original = JSON.parse(readFileSync(article.sourcePath, 'utf8')) as Record<string, unknown>
  writeFileSync(article.sourcePath, `${JSON.stringify({ ...original, digest: '摘要里的独有词' })}\n`, 'utf8')
  const post = await createItem('x', '跨稿令牌标题', { body: '正文有跨稿令牌以及第二个跨稿令牌' })
  const film = await createItem('douyin', '视频稿标题', { caption: '这是视频跨稿检索文案' })
  const blockArticle = await createItem('zhihu', '知乎结构稿', {
    blocks: [{ type: 'paragraph', text: '结构块里的知乎跨稿检索' }],
  })
  const note = await createItem('xiaohongshu', '小红书图文稿', { body: '图文正文', topics: ['图文话题检索'] })
  expect(post.ok && film.ok && blockArticle.ok && note.ok).toBe(true)
  if (!post.ok || !film.ok || !blockArticle.ok || !note.ok) return
  try {
    const articleHit = search('测试内容')
    const articleRow = articleHit.items.find((item) => item.id === article.id)
    expect(articleRow?.collection).toBe('wechat.articles')
    expect(articleRow?.href).toBe(`/wechat/articles/${article.id}`)
    expect(articleRow?.hits.some((hit) => hit.field === 'body' && hit.snippet.includes('测试内容'))).toBe(true)
    expect(search('摘要里的独有词').items.find((item) => item.id === article.id)?.hits[0]?.field).toBe('digest')
    expect(search('').total).toBe(0)

    const postHit = search('跨稿令牌')
    const postRow = postHit.items.find((item) => item.id === post.data.id)
    expect(postRow?.collection).toBe('x.posts')
    expect(postRow?.href).toBe(`/x/posts/${post.data.id}`)
    expect(postRow?.hits.map((hit) => hit.field)).toEqual(expect.arrayContaining(['title', 'body']))
    expect(postRow?.hits.filter((hit) => hit.field === 'body')).toHaveLength(2)
    expect(postHit.total).toBe(postHit.items.reduce((sum, item) => sum + item.hits.length, 0))

    const filmHit = search('视频跨稿检索')
    const filmRow = filmHit.items.find((item) => item.id === film.data.id)
    expect(filmRow?.collection).toBe('douyin.films')
    expect(filmRow?.href).toBe(`/douyin/films/${film.data.id}`)
    expect(filmRow?.hits.some((hit) => hit.field === 'body' && hit.snippet.includes('视频跨稿检索'))).toBe(true)

    const blockHit = search('知乎跨稿检索')
    const blockRow = blockHit.items.find((item) => item.id === blockArticle.data.id)
    expect(blockRow?.collection).toBe('zhihu.articles')
    expect(blockRow?.href).toBe(`/zhihu/articles/${blockArticle.data.id}`)
    expect(blockRow?.hits.some((hit) => hit.field === 'body' && hit.snippet.includes('知乎跨稿检索'))).toBe(true)

    const noteHit = search('图文话题检索')
    const noteRow = noteHit.items.find((item) => item.id === note.data.id)
    expect(noteRow?.collection).toBe('xiaohongshu.notes')
    expect(noteRow?.href).toBe(`/xiaohongshu/notes/${note.data.id}`)
    expect(noteRow?.hits.some((hit) => hit.field === 'body' && hit.snippet.includes('图文话题检索'))).toBe(true)

    expect(existsSync(path.join(CONTENT_ROOT, '.onebis', 'index', 'search.db'))).toBe(true)
  } finally {
    deletePiece('wechat', article.id, false)
    deletePiece('x', post.data.id, false)
    deletePiece('douyin', film.data.id, false)
    deletePiece('zhihu', blockArticle.data.id, false)
    deletePiece('xiaohongshu', note.data.id, false)
  }
})

test('长查询按 BM25 标题优先，短查询走 LIKE 回退，特殊字符按字面匹配', async () => {
  const titleMatch = await createItem('x', '星河检索标题命中', { body: '正文没有目标词' })
  const bodyMatch = await createItem('x', '普通标题', { body: '正文里出现星河检索' })
  const special = await createItem('x', '100%_安全搜索', { body: '包含 "引号" 与 C++ 的正文' })
  const multiline = await createItem('x', '跨行正文稿', { body: '第一段星河\n\t检索尾部' })
  expect(titleMatch.ok && bodyMatch.ok && special.ok && multiline.ok).toBe(true)
  if (!titleMatch.ok || !bodyMatch.ok || !special.ok || !multiline.ok) return
  try {
    const long = search('星河检索')
    const longIds = long.items.map((item) => item.id)
    expect(longIds.indexOf(titleMatch.data.id)).toBeGreaterThanOrEqual(0)
    expect(longIds.indexOf(bodyMatch.data.id)).toBeGreaterThanOrEqual(0)
    expect(longIds.indexOf(titleMatch.data.id)).toBeLessThan(longIds.indexOf(bodyMatch.data.id))
    expect(long.items.find((item) => item.id === titleMatch.data.id)?.hits[0]?.field).toBe('title')
    expect(long.items.find((item) => item.id === bodyMatch.data.id)?.hits[0]?.field).toBe('body')

    const short = search('星河')
    const shortIds = short.items.map((item) => item.id)
    expect(shortIds).toContain(titleMatch.data.id)
    expect(shortIds).toContain(bodyMatch.data.id)
    expect(shortIds.indexOf(titleMatch.data.id)).toBeLessThan(shortIds.indexOf(bodyMatch.data.id))
    expect(search('星').items.map((item) => item.id)).toEqual(expect.arrayContaining([titleMatch.data.id, bodyMatch.data.id, multiline.data.id]))
    expect(search('   ')).toEqual({ query: '', total: 0, items: [] })

    const percent = search('100%_')
    expect(percent.items.find((item) => item.id === special.data.id)?.hits[0]?.snippet).toContain('100%_')
    for (const query of ['%_', '"引号"', 'C++']) {
      expect(search(query).items.some((item) => item.id === special.data.id), query).toBe(true)
    }
    expect(search('星河\u0000检索').items.map((item) => item.id)).toEqual(longIds)
    expect(search('星河 检索').items.some((item) => item.id === multiline.data.id)).toBe(true)
  } finally {
    deletePiece('x', titleMatch.data.id)
    deletePiece('x', bodyMatch.data.id)
    deletePiece('x', special.data.id)
    deletePiece('x', multiline.data.id)
  }
})

test('保存和删除稿件后索引立即增量更新', async () => {
  const created = await createItem('x', '旧标题检索词', { body: '旧正文检索词' })
  expect(created.ok).toBe(true)
  if (!created.ok) return
  const id = created.data.id
  try {
    expect(search('旧标题检索词').items.some((item) => item.id === id)).toBe(true)
    const saved = await saveItem('x', id, { title: '新标题检索词', body: '新正文检索词' }, created.data.revision)
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    expect(search('新标题检索词').items.find((item) => item.id === id)?.title).toBe('新标题检索词')
    expect(search('旧标题检索词').items.some((item) => item.id === id)).toBe(false)
    expect(search('旧正文检索词').items.some((item) => item.id === id)).toBe(false)

    deletePiece('x', id)
    expect(search('新标题检索词').items.some((item) => item.id === id)).toBe(false)
    expect(search('新正文检索词').items.some((item) => item.id === id)).toBe(false)
  } finally {
    deletePiece('x', id, false)
  }
})

test('外部改写与删除稿件文件后，监听事件推动索引更新', async () => {
  const article = createStagedArticle('_studio-search-watch')
  startContentWatch()
  await new Promise((resolve) => setTimeout(resolve, 400))
  try {
    expect(search('外部编辑正文词').items.some((item) => item.id === article.id)).toBe(false)
    const original = JSON.parse(readFileSync(article.sourcePath, 'utf8')) as Record<string, unknown>
    const edited = {
      ...original,
      title: '外部编辑标题词',
      blocks: [{ type: 'paragraph', text: '外部编辑正文词' }],
    }
    writeFileSync(article.sourcePath, `${JSON.stringify(edited)}\n`, 'utf8')
    const updated = await waitFor('外部编辑正文词', (payload) => payload.items.some((item) => item.id === article.id))
    expect(updated.items.find((item) => item.id === article.id)?.title).toBe('外部编辑标题词')

    rmSync(itemDir('wechat', article.id), { recursive: true, force: true })
    const deleted = await waitFor('外部编辑正文词', (payload) => !payload.items.some((item) => item.id === article.id))
    expect(deleted.items.some((item) => item.id === article.id)).toBe(false)
  } finally {
    stopContentWatch()
    emitStudioEvent({ type: 'item.deleted', channel: 'wechat', id: article.id, source: 'desk' })
    article.cleanup()
  }
})

test('索引损坏或稿件在进程外变更后，下次启动能自愈并重建', () => {
  const root = mkdtempSync(path.join(tmpdir(), 'onebis-search-recover-'))
  const sourceArticle = path.join(STUDIO_PACKAGE_ROOT, 'examples', 'wechat', 'items', '01')
  const articleDir = path.join(root, 'wechat', 'items', '01')
  mkdirSync(path.dirname(articleDir), { recursive: true })
  cpSync(sourceArticle, articleDir, { recursive: true })
  const indexDir = path.join(root, '.onebis', 'index')
  mkdirSync(indexDir, { recursive: true })
  writeFileSync(path.join(indexDir, 'search.db'), 'not a sqlite database')
  const searchInChild = (query: string): SearchPayload => {
    const script = `const { searchAll } = await import('./src/server/search.ts')\nconsole.log(JSON.stringify(searchAll(${JSON.stringify(query)})))`
    const output = execFileSync(process.execPath, ['--import', 'tsx', '--input-type=module', '-e', script], {
      cwd: path.resolve(STUDIO_PACKAGE_ROOT),
      env: { ...process.env, STUDIO_CONTENT_ROOT: root },
      encoding: 'utf8',
    })
    return JSON.parse(output.trim().split('\n').at(-1) ?? '{}') as SearchPayload
  }
  try {
    const rebuilt = searchInChild('规定就是规定')
    expect(rebuilt.items.some((item) => item.id === '01')).toBe(true)

    const contentFile = path.join(articleDir, 'content.json')
    const content = JSON.parse(readFileSync(contentFile, 'utf8')) as {
      title: string
      blocks: { type: string; text?: string }[]
    }
    content.title = '重启后索引自愈词'
    content.blocks = [{ type: 'paragraph', text: '重启后索引自愈正文' }]
    writeFileSync(contentFile, `${JSON.stringify(content)}\n`, 'utf8')

    const reconciled = searchInChild('重启后索引自愈词')
    expect(reconciled.items.find((item) => item.id === '01')?.title).toBe('重启后索引自愈词')
    expect(searchInChild('规定就是规定').items.some((item) => item.id === '01')).toBe(false)

    rmSync(articleDir, { recursive: true, force: true })
    expect(searchInChild('重启后索引自愈词').items.some((item) => item.id === '01')).toBe(false)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}, 20_000)