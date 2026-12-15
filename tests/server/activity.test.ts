import { existsSync, rmSync } from 'node:fs'
import { test, expect } from 'vitest'
import { handleApi } from '../../src/server/api.ts'
import { activityFile, readActivityPage } from '../../src/core/activity.ts'
import { emitItemWrite, emitStudioEvent, subscribeStudioEvents, type StoredEvent } from '../../src/core/events.ts'
import { changedFields } from '../../src/core/patchFields.ts'
import { createStagedArticle } from '../stagedArticle.ts'

function api(path: string, req?: { method?: string; body?: string }) {
  return handleApi(new URL(path, 'http://127.0.0.1'), req)
}

function bodyOf<T = Record<string, unknown>>(result: ReturnType<typeof api>): T {
  return JSON.parse(result?.body ?? '{}') as T
}

test('补丁字段排除修订号和生成稿标记', () => {
  expect(
    changedFields({ title: '新标题', expectedRevision: 'r', clientId: 'c', generatedText: 'g', digest: undefined }),
  ).toEqual(['title'])
})

test('新建写入只发新建事件，不再补一条条件变化', () => {
  const events: StoredEvent[] = []
  const stop = subscribeStudioEvents((event) => events.push(event))
  try {
    emitItemWrite({ channel: 'wechat', id: 'write-create', revision: 'r1', source: 'mcp', created: true, afterReady: true })
    expect(events.map((event) => event.type)).toEqual(['item.created'])
  } finally {
    stop()
  }
})

test('写入只在导出条件真变化时补一条方向事件', () => {
  const events: StoredEvent[] = []
  const stop = subscribeStudioEvents((event) => events.push(event))
  try {
    emitItemWrite({
      channel: 'wechat',
      id: 'write-ready',
      revision: 'r1',
      source: 'mcp',
      changed: ['title'],
      beforeReady: false,
      afterReady: true,
    })
    emitItemWrite({
      channel: 'wechat',
      id: 'write-ready',
      revision: 'r2',
      source: 'mcp',
      changed: ['title'],
      beforeReady: true,
      afterReady: true,
    })
    expect(events.map((event) => event.type)).toEqual(['item.updated', 'readiness.changed', 'item.updated'])
    const readiness = events.find((event) => event.type === 'readiness.changed')
    expect(readiness && readiness.type === 'readiness.changed' ? [readiness.from, readiness.to] : null).toEqual([false, true])
  } finally {
    stop()
  }
})

test('复制接口拒绝未标明类型的写入', () => {
  const list = bodyOf<{ items: { id: string }[] }>(api('/api/articles')).items
  const result = api('/api/activity', {
    method: 'POST',
    body: JSON.stringify({ channel: 'wechat', id: list[0]?.id ?? '' }),
  })
  expect(result?.status).toBe(400)
})

test('操作记录只落盘值得回看的事件', () => {
  const id = 'activity-persist'
  const file = activityFile('wechat', id)
  if (file) rmSync(file, { force: true })
  emitStudioEvent({ type: 'item.updated', channel: 'wechat', id, revision: 'a', source: 'desk' })
  expect(file && existsSync(file)).toBe(false)
  emitStudioEvent({ type: 'item.updated', channel: 'wechat', id, revision: 'b', source: 'mcp', changed: ['title'] })
  emitStudioEvent({ type: 'progress', channel: 'wechat', id, stage: 'draft', step: 'x', message: '写入中', source: 'mcp' })
  const page = readActivityPage('wechat', id)
  expect(page.rows).toHaveLength(1)
  const row = page.rows[0]
  expect(row && row.type === 'item.updated' ? row.changed : null).toEqual(['title'])
})

test('复制经服务端落盘，并按游标翻页', () => {
  const list = bodyOf<{ items: { id: string }[] }>(api('/api/articles')).items
  const id = list[0]?.id ?? ''
  expect(id).toBeTruthy()
  const file = activityFile('wechat', id)
  if (file) rmSync(file, { force: true })
  for (let i = 0; i < 3; i += 1) {
    expect(api('/api/activity', { method: 'POST', body: JSON.stringify({ channel: 'wechat', id, type: 'copied' }) })?.status).toBe(200)
  }
  const first = bodyOf<{ rows: { type: string }[]; nextBefore: number | null }>(
    api(`/api/activity?channel=wechat&id=${encodeURIComponent(id)}&limit=2`),
  )
  expect(first.rows).toHaveLength(2)
  expect(first.rows[0]?.type).toBe('copied')
  expect(first.nextBefore).toBe(1)
  const older = bodyOf<{ rows: unknown[]; nextBefore: number | null }>(
    api(`/api/activity?channel=wechat&id=${encodeURIComponent(id)}&limit=2&before=1`),
  )
  expect(older.rows).toHaveLength(1)
  expect(older.nextBefore).toBe(null)
})

test('调整阶段时导出条件只在真变化时记一条', () => {
  const staged = createStagedArticle('activity-stage')
  try {
    const detail = bodyOf<{ stage: string; revision: string; readiness: { exportReady: boolean } }>(api(`/api/articles/${staged.id}`))
    const beforeReady = detail.readiness.exportReady
    const result = api(`/api/articles/${staged.id}/stage`, {
      method: 'POST',
      body: JSON.stringify({ stage: 'review', expectedRevision: detail.revision }),
    })
    expect(result?.status).toBe(200)
    const afterReady = bodyOf<{ readiness: { exportReady: boolean } }>(result).readiness.exportReady
    const rows = readActivityPage('wechat', staged.id).rows
    const stageRow = rows.find((row) => row.type === 'stage.changed')
    expect(stageRow?.from).toBe(detail.stage)
    expect(stageRow?.to).toBe('review')
    const readiness = rows.filter((row) => row.type === 'readiness.changed')
    expect(readiness).toHaveLength(beforeReady === afterReady ? 0 : 1)
    if (beforeReady !== afterReady) {
      expect(readiness[0]?.from).toBe(beforeReady)
      expect(readiness[0]?.to).toBe(afterReady)
    }
  } finally {
    staged.cleanup()
  }
})

test('桌面保存带实际字段，不重复发导出条件', () => {
  const staged = createStagedArticle('activity-patch')
  const events: StoredEvent[] = []
  const stop = subscribeStudioEvents((event) => events.push(event))
  try {
    const detail = bodyOf<{ revision: string; readiness: { exportReady: boolean } }>(api(`/api/articles/${staged.id}`))
    const beforeReady = detail.readiness.exportReady
    const result = api(`/api/articles/${staged.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ title: '新标题', expectedRevision: detail.revision }),
    })
    expect(result?.status).toBe(200)
    const afterReady = bodyOf<{ readiness: { exportReady: boolean } }>(result).readiness.exportReady
    const updated = events.find((event) => event.type === 'item.updated')
    expect(updated && updated.type === 'item.updated' ? updated.changed : null).toEqual(['title'])
    const readiness = events.filter((event) => event.type === 'readiness.changed')
    expect(readiness).toHaveLength(beforeReady === afterReady ? 0 : 1)
  } finally {
    stop()
    staged.cleanup()
  }
})
