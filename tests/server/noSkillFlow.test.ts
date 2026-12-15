import { rmSync } from 'node:fs'
import path from 'node:path'
import { test, expect } from 'vitest'
import { checkItem, createItem, exportItem, getPipeline, saveItem, setItemStage } from '../../src/channels/service.ts'
import { itemDir } from '../../src/core/itemStore.ts'

test('不读 skill 也能走完起草、审校和导出', async () => {
  const pipeline = getPipeline('x')
  expect(pipeline.ok).toBe(true)
  if (!pipeline.ok) return
  expect(pipeline.data.stages).toEqual([
    { id: 'draft', label: '起草' },
    { id: 'review', label: '审校' },
    { id: 'published', label: '发布' },
  ])

  const created = await createItem('x', '无技能流程', { body: '一段可以导出的短帖。' })
  expect(created.ok).toBe(true)
  if (!created.ok) return
  const id = created.data.id
  try {
    const draftExport = exportItem('x', id)
    expect(draftExport.ok).toBe(true)
    if (draftExport.ok) expect(draftExport.data).toMatchObject({ preview: true, channel: 'x', id })

    const saved = await saveItem('x', id, { body: '一段可以导出的短帖。' }, created.data.revision)
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    const blocked = await setItemStage('x', id, 'published', saved.data.revision)
    expect(blocked.ok).toBe(false)
    const review = await setItemStage('x', id, 'review', saved.data.revision)
    expect(review.ok).toBe(true)
    const readiness = checkItem('x', id)
    expect(readiness.ok).toBe(true)
    if (readiness.ok) {
      expect(readiness.data.exportReady).toBe(true)
      expect(readiness.data.items.every((item) => item.done)).toBe(true)
    }
    const exported = exportItem('x', id)
    expect(exported.ok).toBe(true)
    if (exported.ok && !('preview' in exported.data)) expect(exported.data.format).toBeTruthy()
  } finally {
    rmSync(path.join(itemDir('x', id)), { recursive: true, force: true })
  }
})
