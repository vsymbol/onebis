import { test, expect } from 'vitest';
import type { Block } from '../../src/core/blocks.ts'
import {
  closeEditGroup,
  editGroup,
  emptyEditHistory,
  isRedoKey,
  isUndoKey,
  recordDocEdit,
  redoDocEdit,
  structureGroup,
  undoDocEdit,
  type DocSnapshot,
} from '../../src/core/editHistory.ts'

const para = (text: string): Block => ({ type: 'paragraph', text })

function snap(text: string, focus = '0'): DocSnapshot {
  return { title: '题', digest: '摘', blocks: [para(text)], focus }
}

test('⌘Z / Ctrl+Z 是撤销，⇧⌘Z 与 Ctrl+Y 是重做', () => {
  expect(
    isUndoKey({ key: 'z', metaKey: true, ctrlKey: false, shiftKey: false, altKey: false })
  ).toBe(true)
  expect(
    isUndoKey({ key: 'z', metaKey: false, ctrlKey: true, shiftKey: false, altKey: false })
  ).toBe(true)
  expect(
    isUndoKey({ key: 'z', metaKey: true, ctrlKey: false, shiftKey: true, altKey: false })
  ).toBe(false)
  expect(
    isRedoKey({ key: 'z', metaKey: true, ctrlKey: false, shiftKey: true, altKey: false })
  ).toBe(true)
  expect(
    isRedoKey({ key: 'y', metaKey: false, ctrlKey: true, shiftKey: false, altKey: false })
  ).toBe(true)
  expect(
    isRedoKey({ key: 'y', metaKey: true, ctrlKey: false, shiftKey: false, altKey: false })
  ).toBe(false)
  expect(
    isUndoKey({ key: 'z', metaKey: true, ctrlKey: false, shiftKey: false, altKey: true })
  ).toBe(false)
})

test('同一格连续改字合成一步；插入删除各记一步', () => {
  const start = snap('甲。')
  const typed = snap('甲。乙。')
  const typedMore = snap('甲。乙。丙。')
  const afterInsert: DocSnapshot = { ...typedMore, blocks: [para('甲。乙。丙。'), para('')], focus: '1' }

  let history = emptyEditHistory()
  history = recordDocEdit(history, start, typed, editGroup('0'))
  history = recordDocEdit(history, typed, typedMore, editGroup('0'))
  expect(history.past.length).toBe(1)

  history = recordDocEdit(history, typedMore, afterInsert, structureGroup())
  expect(history.past.length).toBe(2)

  const undone = undoDocEdit(history, afterInsert)!
  expect(undone).toBeTruthy()
  expect(undone.value).toEqual(typedMore)
  const undoneType = undoDocEdit(undone.history, undone.value)!
  expect(undoneType).toBeTruthy()
  expect(undoneType.value).toEqual(start)

  const redone = redoDocEdit(undoneType.history, undoneType.value)!
  expect(redone).toBeTruthy()
  expect(redone.value).toEqual(typedMore)
})

test('加号插入与删除各记一步，可撤销再重做', () => {
  const start = snap('甲。')
  const afterInsert: DocSnapshot = {
    ...start,
    blocks: [para('甲。'), { type: 'compare', rows: [{ left: '', right: '' }] }],
    focus: '1.r0l',
  }
  const afterDelete = snap('甲。')

  let history = emptyEditHistory()
  history = recordDocEdit(history, start, afterInsert, structureGroup())
  history = recordDocEdit(history, afterInsert, afterDelete, structureGroup())
  expect(history.past.length).toBe(2)

  const undoneDelete = undoDocEdit(history, afterDelete)!
  expect(undoneDelete).toBeTruthy()
  expect(undoneDelete.value).toEqual(afterInsert)
  const undoneInsert = undoDocEdit(undoneDelete.history, undoneDelete.value)!
  expect(undoneInsert).toBeTruthy()
  expect(undoneInsert.value).toEqual(start)
  const redoneInsert = redoDocEdit(undoneInsert.history, undoneInsert.value)!
  expect(redoneInsert).toBeTruthy()
  expect(redoneInsert.value).toEqual(afterInsert)
})

test('写盘后同一格再改字是新的一步', () => {
  const start = snap('甲。')
  const firstSave = snap('甲。乙。')
  const secondSave = snap('甲。乙。丙。')

  let history = emptyEditHistory()
  history = recordDocEdit(history, start, firstSave, editGroup('0'))
  history = closeEditGroup(history)
  history = recordDocEdit(history, firstSave, secondSave, editGroup('0'))
  expect(history.past.length).toBe(2)

  const undone = undoDocEdit(history, secondSave)!
  expect(undone).toBeTruthy()
  expect(undone.value).toEqual(firstSave)
  const undoneEarlier = undoDocEdit(undone.history, undone.value)!
  expect(undoneEarlier).toBeTruthy()
  expect(undoneEarlier.value).toEqual(start)
})

test('标题、摘要与正文同一条序列，可交错撤销', () => {
  const start = snap('甲。', 'head.title')
  const titled: DocSnapshot = { ...start, title: '新题', focus: 'head.title' }
  const digested: DocSnapshot = { ...titled, digest: '新摘', focus: 'head.digest' }
  const inserted: DocSnapshot = {
    ...digested,
    blocks: [para('甲。'), para('')],
    focus: '1',
  }

  let history = emptyEditHistory()
  history = recordDocEdit(history, start, titled, editGroup('head.title'))
  history = closeEditGroup(history)
  history = recordDocEdit(history, titled, digested, editGroup('head.digest'))
  history = recordDocEdit(history, digested, inserted, structureGroup())
  expect(history.past.length).toBe(3)

  const undoneInsert = undoDocEdit(history, inserted)!
  expect(undoneInsert).toBeTruthy()
  expect(undoneInsert.value).toEqual(digested)
  const undoneDigest = undoDocEdit(undoneInsert.history, undoneInsert.value)!
  expect(undoneDigest).toBeTruthy()
  expect(undoneDigest.value).toEqual(titled)
  const undoneTitle = undoDocEdit(undoneDigest.history, undoneDigest.value)!
  expect(undoneTitle).toBeTruthy()
  expect(undoneTitle.value).toEqual(start)
})

test('图文和视频用同一套记录，比较函数由调用方传入', () => {
  type Shot = { title: string; body: string }
  const same = (a: Shot, b: Shot) => a.title === b.title && a.body === b.body
  const start = { title: '题', body: '甲' }
  const typed = { title: '题', body: '甲乙' }
  const titled = { title: '新题', body: '甲乙' }
  let history = emptyEditHistory<Shot>()
  history = recordDocEdit(history, start, typed, editGroup('body'), same)
  history = recordDocEdit(history, typed, { title: '题', body: '甲乙丙' }, editGroup('body'), same)
  expect(history.past).toEqual([start])
  history = recordDocEdit(history, { title: '题', body: '甲乙丙' }, titled, editGroup('title'), same)
  const undone = undoDocEdit(history, titled)
  expect(undone?.value).toEqual({ title: '题', body: '甲乙丙' })
  expect(redoDocEdit(undone!.history, undone!.value)?.value).toEqual(titled)
})

test('没有历史时撤销重做为空', () => {
  const present = snap('甲。')
  expect(undoDocEdit(emptyEditHistory(), present)).toBe(null)
  expect(redoDocEdit(emptyEditHistory(), present)).toBe(null)
})
