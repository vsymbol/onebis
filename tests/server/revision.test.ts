import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { test, expect } from 'vitest'
import { createItem, getItem, saveItem, setItemStage } from '../../src/channels/service.ts'
import { contentFile, itemDir, readItemMeta } from '../../src/core/itemStore.ts'

test('外部编辑器只改正文时，读取和冲突检查使用正文的新修订号', async () => {
  const created = await createItem('x', '外部文件修订测试', { body: '第一版' })
  expect(created.ok).toBe(true)
  if (!created.ok) return
  const id = created.data.id
  const file = contentFile('x', id)
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
    raw.title = '外部编辑器写入的标题'
    writeFileSync(file, JSON.stringify(raw, null, 2))
    const current = readItemMeta('x', id)
    expect(current?.revision).not.toBe(created.data.revision)

    const stale = await saveItem('x', id, { body: '网页旧草稿' }, created.data.revision)
    expect(stale.ok).toBe(false)
    if (!stale.ok && stale.error.code === 'conflict') expect(stale.error.revision).toBe(current?.revision)

    const saved = await saveItem('x', id, { body: '基于外部新版本保存' }, current?.revision)
    expect(saved.ok).toBe(true)
  } finally {
    rmSync(path.join(itemDir('x', id)), { recursive: true, force: true })
  }
})

test.each([
  { channel: 'x', fields: { body: '发布时的正文' }, outlet: 'x', metric: 'impression' },
  { channel: 'wechat', fields: { blocks: [{ type: 'paragraph', text: '发布时的正文' }] }, outlet: 'wechat', metric: 'read' },
] as const)('$channel 只更新发布记录时不改变正文修订号', async ({ channel, fields, outlet, metric }) => {
  const created = await createItem(channel, '发布记录修订测试', fields)
  expect(created.ok, created.ok ? '' : created.error.message).toBe(true)
  if (!created.ok) return
  const id = created.data.id
  try {
    const review = await setItemStage(channel, id, 'review', created.data.revision)
    expect(review.ok, review.ok ? '' : review.error.message).toBe(true)
    if (!review.ok) return
    const published = await setItemStage(channel, id, 'published', review.data.revision)
    expect(published.ok, published.ok ? '' : published.error.message).toBe(true)
    if (!published.ok) return
    expect(published.data.publishedBehind).toBe(false)

    const recorded = await saveItem(channel, id, {
      ship: { [outlet]: { url: 'https://example.com/post/123', stats: { capturedAt: '2026-12-31', metrics: { [metric]: 100 } } } },
    }, published.data.revision)
    expect(recorded.ok, recorded.ok ? '' : recorded.error.message).toBe(true)
    if (!recorded.ok) return
    expect(recorded.data.revision).toBe(published.data.revision)
    expect(recorded.data.publishedRevision).toBe(published.data.publishedRevision)
    expect(recorded.data.publishedBehind).toBe(false)
    expect(recorded.data.ship[outlet]?.url).toBe('https://example.com/post/123')

    const file = contentFile(channel, id)
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
    raw.ship = { [outlet]: { url: 'https://example.com/edited-outside', stats: null } }
    writeFileSync(file, JSON.stringify(raw, null, 2))
    const externalShipOnly = getItem(channel, id)
    expect(externalShipOnly.ok).toBe(true)
    if (externalShipOnly.ok) expect(externalShipOnly.data.revision).toBe(published.data.revision)

    const changed = await saveItem(channel, id, channel === 'x'
      ? { body: '发布后真正修改的正文' }
      : { blocks: [{ type: 'paragraph', text: '发布后真正修改的正文' }] }, published.data.revision)
    expect(changed.ok, changed.ok ? '' : changed.error.message).toBe(true)
    if (!changed.ok) return
    expect(changed.data.revision).not.toBe(published.data.revision)
    expect(changed.data.publishedBehind).toBe(true)

    const stale = await saveItem(channel, id, channel === 'x'
      ? { body: '沿用旧修订号' }
      : { blocks: [{ type: 'paragraph', text: '沿用旧修订号' }] }, published.data.revision)
    expect(stale.ok).toBe(false)
    if (!stale.ok) expect(stale.error.code).toBe('conflict')
  } finally {
    rmSync(path.join(itemDir(channel, id)), { recursive: true, force: true })
  }
})

test('保存缺少或不匹配 revision 时拒绝，并带回当前 revision', async () => {
  const created = await createItem('x', '修订测试', { body: '第一版' })
  expect(created.ok).toBe(true)
  if (!created.ok) return
  const id = created.data.id
  try {
    const missing = await saveItem('x', id, { body: '第二版' })
    expect(missing.ok).toBe(false)
    if (!missing.ok) expect(missing.error.code).toBe('invalid_patch')

    const conflict = await saveItem('x', id, { body: '第二版' }, 'not-the-revision')
    expect(conflict.ok).toBe(false)
    if (!conflict.ok) {
      expect(conflict.error.code).toBe('conflict')
      expect(conflict.error.revision).toBe(created.data.revision)
    }

    const saved = await saveItem('x', id, { body: '第二版' }, created.data.revision)
    expect(saved.ok).toBe(true)
    if (saved.ok) expect(saved.data.revision).not.toBe(created.data.revision)
  } finally {
    rmSync(path.join(itemDir('x', id)), { recursive: true, force: true })
  }
})
