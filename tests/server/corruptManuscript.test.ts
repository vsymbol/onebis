import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import { createDefaultItem, createItem, listItems } from '../../src/channels/service.ts'
import { contentFile, itemDir } from '../../src/core/itemStore.ts'
import { loadOutbox, outboxDirectory, parseOutbox } from '../../src/core/outbox.ts'
import { revisionOfContent } from '../../src/core/itemStore.ts'
import { handleApi } from '../../src/server/api.ts'
import { getItem, saveItem } from '../../src/channels/service.ts'
import { writeArtifact } from '../../src/core/artifacts.ts'
import { symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { createStagedArticle } from '../stagedArticle.ts'
import { articleImagePath } from '../../src/server/viteApiPlugin.ts'

function api(pathname: string, req?: { method?: string; body?: string }) {
  return handleApi(new URL(pathname, 'http://127.0.0.1'), req)
}

test('损坏的稿件正文不会从列表中静默消失', async () => {
  const created = await createItem('x', '损坏正文探测', { body: '原始内容' })
  expect(created.ok).toBe(true)
  if (!created.ok) return
  const id = created.data.id
  try {
    writeFileSync(contentFile('x', id), '{broken-json', 'utf8')
    expect(() => loadOutbox(outboxDirectory('x'), 'x')).toThrow(new RegExp(`x/${id}.*content\\.json`))
    const listed = listItems('x', {})
    expect(listed.ok).toBe(true)
    if (listed.ok) expect(listed.data.readErrors.join('\n')).toMatch(new RegExp(`x/${id}.*content\\.json`))
  } finally {
    const { rmSync } = await import('node:fs')
    rmSync(itemDir('x', id), { recursive: true, force: true })
  }
})

test('损坏的元数据明确指出 item.json，而不是被当成缺少稿件', async () => {
  const created = await createItem('x', '损坏元数据探测', { body: '原始内容' })
  expect(created.ok).toBe(true)
  if (!created.ok) return
  const id = created.data.id
  const meta = path.join(itemDir('x', id), 'item.json')
  try {
    writeFileSync(meta, '{broken-json', 'utf8')
    expect(() => loadOutbox(outboxDirectory('x'), 'x')).toThrow(/item\.json/)
  } finally {
    const { rmSync } = await import('node:fs')
    rmSync(itemDir('x', id), { recursive: true, force: true })
  }
})

test('HTTP 列表保留正常稿件，并单独报告坏稿', async () => {
  const good = await createItem('x', '正常稿件', { body: '正常正文' })
  const broken = await createItem('x', '待损坏稿件', { body: '稍后损坏' })
  expect(good.ok && broken.ok).toBe(true)
  if (!good.ok || !broken.ok) return
  const brokenId = broken.data.id
  try {
    writeFileSync(contentFile('x', brokenId), '{broken-json', 'utf8')
    const response = api('/api/x')
    expect(response?.status).toBe(200)
    const payload = JSON.parse(response?.body ?? '{}') as { items: { id: string }[]; readErrors: string[] }
    expect(payload.items.some((row) => row.id === good.data.id)).toBe(true)
    expect(payload.readErrors.join('\n')).toMatch(new RegExp(`x/${brokenId}.*content\\.json`))
    expect(() => api(`/api/x/${brokenId}`)).toThrow(/content\.json/)
  } finally {
    const { rmSync } = await import('node:fs')
    rmSync(itemDir('x', brokenId), { recursive: true, force: true })
    rmSync(itemDir('x', good.data.id), { recursive: true, force: true })
  }
})

test('同渠道坏稿不影响正常稿的详情、保存和附件读取', async () => {
  const good = await createItem('x', '正常稿', { body: '第一版' })
  const broken = await createItem('x', '坏稿', { body: '正文' })
  expect(good.ok && broken.ok).toBe(true)
  if (!good.ok || !broken.ok) return
  try {
    writeFileSync(contentFile('x', broken.data.id), '{broken', 'utf8')
    expect(getItem('x', good.data.id).ok).toBe(true)
    const saved = await saveItem('x', good.data.id, { body: '第二版' }, good.data.revision)
    expect(saved.ok, saved.ok ? '' : saved.error.message).toBe(true)
  } finally {
    const { rmSync } = await import('node:fs')
    rmSync(itemDir('x', good.data.id), { recursive: true, force: true })
    rmSync(itemDir('x', broken.data.id), { recursive: true, force: true })
  }
})

test('解析详情时修订号来自传入的同一份正文，不重读磁盘', async () => {
  const created = await createItem('x', '修订号一致性', { body: '第一版' })
  expect(created.ok).toBe(true)
  if (!created.ok) return
  const id = created.data.id
  const file = contentFile('x', id)
  try {
    const first = readFileSync(file, 'utf8')
    const changed = JSON.parse(first) as Record<string, unknown>
    changed.body = '磁盘上的第二版'
    writeFileSync(file, JSON.stringify(changed), 'utf8')
    const parsed = parseOutbox(first, file, 'x', id)
    expect(parsed.revision).toBe(revisionOfContent(first))
    expect('body' in parsed && parsed.body).toBe('第一版')
  } finally {
    rmSync(itemDir('x', id), { recursive: true, force: true })
  }
})

test('附件目录链接不能把文件写到稿件目录之外', async () => {
  const created = await createItem('x', '附件链接探测', { body: '正文' })
  expect(created.ok).toBe(true)
  if (!created.ok) return
  const id = created.data.id
  const outside = mkdtempSync(path.join(tmpdir(), 'onebis-artifact-outside-'))
  try {
    symlinkSync(outside, path.join(itemDir('x', id), 'notes'), 'dir')
    expect(() => writeArtifact({ channel: 'x', id, kind: 'note', name: 'brief.md', format: 'md', content: '不应写出' })).toThrow(/符号链接/)
    expect(readdirSync(outside)).toEqual([])
  } finally {
    const { rmSync } = await import('node:fs')
    rmSync(itemDir('x', id), { recursive: true, force: true })
    rmSync(outside, { recursive: true, force: true })
  }
})

test('坏稿不阻止新建和删除，视频与公众号列表仍保留正常稿', async () => {
  const broken = await createItem('x', '待删除坏稿', { body: '正文' })
  expect(broken.ok).toBe(true)
  if (!broken.ok) return
  const brokenId = broken.data.id
  writeFileSync(contentFile('x', brokenId), '{broken-json', 'utf8')

  const created = await createDefaultItem('x', '未命名', 'desk')
  expect(created.ok, created.ok ? '' : created.error.message).toBe(true)
  const deleted = api(`/api/x/${brokenId}`, { method: 'DELETE' })
  expect(deleted?.status, deleted?.body).toBe(200)

  const video = await createItem('douyin', '正常视频稿', {})
  expect(video.ok).toBe(true)
  if (!video.ok) return
  const videoId = video.data.id
  writeFileSync(contentFile('douyin', videoId), '{broken-json', 'utf8')
  const videoList = JSON.parse(api('/api/douyin')?.body ?? '{}') as { items: { id: string }[]; readErrors: string[] }
  expect(videoList.readErrors.join('\n')).toMatch(new RegExp(`douyin/${videoId}.*content\\.json`))
  const videoMcp = listItems('douyin', {})
  expect(videoMcp.ok).toBe(true)
  if (videoMcp.ok) expect(videoMcp.data.readErrors.join('\n')).toMatch(/douyin\/.*content\.json/)

  const article = createStagedArticle('_studio-corrupt-article')
  writeFileSync(article.sourcePath, '{broken-json', 'utf8')
  try {
    const articleList = JSON.parse(api('/api/articles')?.body ?? '{}') as { items: { id: string }[]; readErrors: string[] }
    expect(articleList.items.some((row) => row.id === '01')).toBe(true)
    expect(articleList.readErrors.join('\n')).toMatch(new RegExp(`wechat/${article.id}.*content\\.json`))
    const articleMcp = listItems('wechat', {})
    expect(articleMcp.ok).toBe(true)
    if (articleMcp.ok) expect(articleMcp.data.readErrors.join('\n')).toMatch(new RegExp(`wechat/${article.id}.*content\\.json`))
  } finally {
    article.cleanup()
    rmSync(itemDir('x', created.ok ? created.data.id : ''), { recursive: true, force: true })
    rmSync(itemDir('douyin', videoId), { recursive: true, force: true })
  }
})

test('媒体路由拒绝稿件或素材目录的祖先符号链接', async () => {
  const created = await createItem('x', '图片链接探测', { body: '正文' })
  expect(created.ok).toBe(true)
  if (!created.ok) return
  const id = created.data.id
  const outside = mkdtempSync(path.join(tmpdir(), 'onebis-media-outside-'))
  const name = 'outside.png'
  writeFileSync(path.join(outside, name), 'outside')
  const assets = path.join(itemDir('x', id), 'assets')
  try {
    rmSync(assets, { recursive: true, force: true })
    symlinkSync(outside, assets, 'dir')
    expect(articleImagePath(id, name)).toBe(null)
  } finally {
    rmSync(itemDir('x', id), { recursive: true, force: true })
    rmSync(outside, { recursive: true, force: true })
  }
})

test('文件在列举后已经消失时仍可忽略删除竞争', () => {
  const dir = path.join(process.env.STUDIO_CONTENT_ROOT ?? '', 'x/items')
  mkdirSync(dir, { recursive: true })
  expect(loadOutbox(dir, 'x')).toEqual(expect.any(Array))
})
