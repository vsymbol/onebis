import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { expect, test } from 'vitest'
import { createItem } from '../../src/channels/service.ts'
import { activityFile } from '../../src/core/activity.ts'
import { subscribeStudioEvents } from '../../src/core/events.ts'
import { itemDir, removeItemDirectory } from '../../src/core/itemStore.ts'
import { handleApi } from '../../src/server/api.ts'
import { copyEn } from '../../web/src/lib/copy/en.ts'
import { copyZh } from '../../web/src/lib/copy/zh.ts'

function api(pathname: string, method = 'GET') {
  return handleApi(new URL(pathname, 'http://127.0.0.1'), { method })
}

test('删除整篇稿件会连同素材和工件一起去掉', async () => {
  const neighbor = itemDir('wechat', '01')
  expect(existsSync(neighbor)).toBe(true)
  const made: { channel: string; id: string; url: string }[] = []
  try {
    const rows = [
      ['wechat', '删除整篇', (id: string) => `/api/articles/${id}`],
      ['x', '删除短帖', (id: string) => `/api/x/${id}`],
      ['douyin', '删除成片', (id: string) => `/api/douyin/${id}`],
    ] as const
    for (const [channel, title, url] of rows) {
      const created = await createItem(channel, title)
      expect(created.ok, created.ok ? '' : created.error.message).toBe(true)
      if (!created.ok) continue
      const id = created.data.id
      const dir = itemDir(channel, id)
      mkdirSync(path.join(dir, 'assets'), { recursive: true })
      writeFileSync(path.join(dir, 'assets', 'keep-me.txt'), '素材')
      mkdirSync(path.join(dir, 'notes'), { recursive: true })
      writeFileSync(path.join(dir, 'notes', 'brief.md'), '工件')
      expect(existsSync(activityFile(channel, id) ?? '')).toBe(true)
      made.push({ channel, id, url: url(id) })
    }

    for (const row of made) {
      const seen: string[] = []
      const stop = subscribeStudioEvents((event) => {
        if (event.type === 'item.deleted' && event.id === row.id) seen.push(event.channel)
      })
      const removed = api(row.url, 'DELETE')
      stop()
      expect(removed?.status).toBe(200)
      expect(existsSync(itemDir(row.channel, row.id))).toBe(false)
      expect(existsSync(activityFile(row.channel, row.id) ?? '')).toBe(false)
      expect(seen).toEqual([row.channel])
      expect(api(row.url, 'DELETE')?.status).toBe(404)
    }
    expect(existsSync(neighbor)).toBe(true)
  } finally {
    for (const row of made) {
      if (existsSync(itemDir(row.channel, row.id))) removeItemDirectory(row.channel, row.id)
    }
  }
})

test('测试夹具和非法编号不能删', () => {
  expect(api('/api/articles/fixture', 'DELETE')?.status).toBe(403)
  expect(() => removeItemDirectory('wechat', '..')).toThrow(/稿件编号无效/)
})

test('删除确认写出稿名和无法恢复', () => {
  expect(copyZh.deletePiece.title('山丘手记')).toBe('删除“山丘手记”？')
  expect(copyZh.deletePiece.title('')).toBe('删除这篇稿件？')
  expect(copyZh.deletePiece.action).toBe('删除稿件')
  expect(copyZh.deletePiece.body).toBe('删除后无法恢复')
  expect(copyEn.deletePiece.body).toBe('This can’t be undone.')
  expect(copyZh.cancel).toBe('取消')
  expect(copyEn.deletePiece.title('Hill Notes')).toBe('Delete “Hill Notes”?')
  expect(copyEn.deletePiece.action).toBe('Delete manuscript')
})
