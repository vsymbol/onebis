import { expect, test } from 'vitest'
import { KEYMAP, keyFor, keymapSections } from '../../web/src/lib/keymap.ts'
import { copyZh } from '../../web/src/lib/copy/zh.ts'

test('键位表与命令面板共用同一份数据，键位不重复', () => {
  const ids = KEYMAP.map((row) => row.id)
  expect(new Set(ids).size).toBe(ids.length)
  expect(keyFor('copy')).toBe('⌘K C')
  expect(keyFor('focus')).toBe('⌘K Z')
  expect(keyFor('search')).toBe('⇧⌘F')
})

test('键位按组排序，输入筛选同时匹配名称和键位', () => {
  const all = keymapSections(copyZh)
  expect(all.map((section) => section.group)).toEqual(['global', 'find', 'document', 'edit', 'view'])
  const byKey = keymapSections(copyZh, '⌘K C')
  expect(byKey.flatMap((section) => section.rows.map((row) => row.id))).toEqual(['copy'])
  const byName = keymapSections(copyZh, '版本')
  expect(byName.flatMap((section) => section.rows.map((row) => row.id))).toEqual(['versions'])
  expect(keymapSections(copyZh, '没有这个动作')).toEqual([])
})
