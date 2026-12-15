import { expect, test } from 'vitest'
import { LINES_BY_MANUSCRIPT, MANUSCRIPT_KINDS } from '../../src/core/manuscript.ts'
import { CHANNEL_KIT, parseKitQuery } from '../../web/src/lib/channelKit.ts'

const lines = MANUSCRIPT_KINDS.flatMap((kind) => [...LINES_BY_MANUSCRIPT[kind]])

test('配置覆盖全部产线，模块顺序跟写稿顺序', () => {
  expect(Object.keys(CHANNEL_KIT).sort()).toEqual([...lines].sort())
  const kinds = ['positioning', 'templates', 'standards']
  for (const line of lines) {
    expect(CHANNEL_KIT[line].modules.map((row) => row.kind)).toEqual(kinds)
  }
  expect(CHANNEL_KIT.zhihu.modules.find((row) => row.kind === 'positioning')?.href).toBeNull()
  for (const line of lines) {
    expect(CHANNEL_KIT[line].modules.find((row) => row.kind === 'templates')?.href).toBeNull()
    expect(CHANNEL_KIT[line].modules.find((row) => row.kind === 'standards')?.href).toBe(`/${line}/standards`)
  }
})

test('三项都有名称', () => {
  for (const line of lines) {
    expect(
      CHANNEL_KIT[line].modules.every((row) => row.label.trim() && row.purpose.trim() && (row.href == null || row.href.trim())),
    ).toBe(true)
  }
  expect(parseKitQuery(null)).toEqual({ open: false, kind: null })
  expect(parseKitQuery('1')).toEqual({ open: true, kind: null })
  expect(parseKitQuery('standards')).toEqual({ open: true, kind: 'standards' })
  expect(parseKitQuery('account')).toEqual({ open: true, kind: 'positioning' })
})
