import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { createItem, exportItem, saveItem, setItemStage } from '../../src/channels/service.ts'
import { CONTENT_ROOT } from '../../src/paths.ts'
import { loadFilms, removeFilmFile } from '../../src/lines/film.ts'

const created: { line: 'douyin' | 'wechat-channels'; id: string }[] = []

afterEach(() => {
  for (const row of created.splice(0)) {
    const film = loadFilms(row.line).find((item) => item.id === row.id)
    if (film) removeFilmFile(film)
  }
})

function track(line: 'douyin' | 'wechat-channels', id: string) {
  created.push({ line, id })
}

test.each(['douyin', 'wechat-channels'] as const)('%s 导出包含本地成片、封面和真实发布文本', async (line) => {
  const initial = await createItem(line, '视频内部标题', { caption: '成片说明', topics: ['旅行'], location: '杭州' })
  expect(initial.ok, initial.ok ? '' : initial.error.message).toBe(true)
  if (!initial.ok) return
  const id = initial.data.id
  track(line, id)
  expect(initial.data.readiness.exportReady).toBe(false)

  const dir = path.join(CONTENT_ROOT, initial.data.itemPath, 'assets')
  mkdirSync(dir, { recursive: true })
  writeFileSync(path.join(dir, 'final.mp4'), Buffer.from('test-video'))
  writeFileSync(path.join(dir, 'cover.png'), Buffer.from('test-cover'))
  const saved = await saveItem(line, id, { video: 'final.mp4', cover: 'cover.png' }, initial.data.revision)
  expect(saved.ok, saved.ok ? '' : saved.error.message).toBe(true)
  if (!saved.ok) return
  expect(saved.data.content).not.toHaveProperty('script')
  expect(saved.data.content).not.toHaveProperty('shots')
  expect(saved.data.readiness.items.find((item) => item.id === 'video')?.done).toBe(true)

  const review = await setItemStage(line, id, 'review', saved.data.revision)
  expect(review.ok, review.ok ? '' : review.error.message).toBe(true)
  const exported = exportItem(line, id)
  expect(exported.ok, exported.ok ? '' : exported.error.message).toBe(true)
  if (!exported.ok) throw new Error(exported.error.message)
  expect('text' in exported.data).toBe(true)
  if (!('text' in exported.data)) throw new Error('视频导出没有返回文本')
  expect(exported.data.text).toBe('视频内部标题\n\n成片说明\n\n#旅行\n\n杭州')
  expect(exported.data.assets).toEqual(expect.arrayContaining([
    expect.objectContaining({ role: 'video', file: 'final.mp4', exists: true }),
    expect.objectContaining({ role: 'cover', file: 'cover.png', exists: true }),
  ]))
})

test('移除成片后不能导出，旧修订号保存返回冲突', async () => {
  const initial = await createItem('douyin', '替换与移除', { caption: '说明' })
  if (!initial.ok) throw new Error(initial.error.message)
  const id = initial.data.id
  track('douyin', id)
  const dir = path.join(CONTENT_ROOT, initial.data.itemPath, 'assets')
  mkdirSync(dir, { recursive: true })
  writeFileSync(path.join(dir, 'one.mp4'), Buffer.from('one'))
  writeFileSync(path.join(dir, 'two.mp4'), Buffer.from('two'))

  const first = await saveItem('douyin', id, { video: 'one.mp4' }, initial.data.revision)
  if (!first.ok) throw new Error(first.error.message)
  const stale = await saveItem('douyin', id, { caption: '别处修改' }, initial.data.revision)
  expect(stale.ok).toBe(false)
  if (!stale.ok) expect(stale.error.code).toBe('conflict')

  const replaced = await saveItem('douyin', id, { video: 'two.mp4' }, first.data.revision)
  expect(replaced.ok, replaced.ok ? '' : replaced.error.message).toBe(true)
  if (!replaced.ok) return
  const removed = await saveItem('douyin', id, { video: '' }, replaced.data.revision)
  expect(removed.ok, removed.ok ? '' : removed.error.message).toBe(true)
  if (!removed.ok) return
  expect(removed.data.readiness.items.find((item) => item.id === 'video')?.done).toBe(false)
  const review = await setItemStage('douyin', id, 'review', removed.data.revision)
  expect(review.ok).toBe(true)
  const exported = exportItem('douyin', id)
  expect(exported.ok).toBe(false)
  if (!exported.ok) expect(exported.error.code).toBe('export_blocked')
})

test('保存了文件名但文件未落盘时，readiness 和导出都不通过', async () => {
  const initial = await createItem('douyin', '缺失成片', { video: 'missing.mp4' })
  expect(initial.ok).toBe(true)
  if (!initial.ok) return
  track('douyin', initial.data.id)
  expect(initial.data.readiness.items.find((item) => item.id === 'video')?.done).toBe(false)
  const review = await setItemStage('douyin', initial.data.id, 'review', initial.data.revision)
  expect(review.ok).toBe(true)
  const exported = exportItem('douyin', initial.data.id)
  expect(exported.ok).toBe(false)
  if (!exported.ok) expect(exported.error.code).toBe('export_blocked')
})
