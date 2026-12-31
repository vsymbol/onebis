import { expect, test } from 'vitest'
import { LINES_BY_MANUSCRIPT, MANUSCRIPT_KINDS } from '../../src/core/manuscript.ts'
import { CHANNEL_KIT, parseKitQuery } from '../../web/src/lib/channelKit.ts'

const lines = MANUSCRIPT_KINDS.flatMap((kind) => [...LINES_BY_MANUSCRIPT[kind]])

test('配置覆盖全部产线，模块顺序跟写稿顺序', () => {
  expect(Object.keys(CHANNEL_KIT).sort()).toEqual([...lines].sort())
  const kinds = ['positioning', 'rules', 'templates']
  for (const line of lines) {
    expect(CHANNEL_KIT[line].modules.map((row) => row.kind)).toEqual(kinds)
  }
  for (const line of lines) {
    expect(CHANNEL_KIT[line].modules.some((row) => 'href' in row)).toBe(false)
  }
})

test('三项都有名称，未知资料键不报错', () => {
  for (const line of lines) {
    expect(CHANNEL_KIT[line].modules.every((row) => row.label.trim() && row.purpose.trim())).toBe(true)
  }
  expect(CHANNEL_KIT.wechat.modules.find((row) => row.kind === 'positioning')?.label).toBe('平台定位')
  expect(CHANNEL_KIT.wechat.modules.find((row) => row.kind === 'rules')?.label).toBe('平台规则')
  expect(CHANNEL_KIT.wechat.modules.find((row) => row.kind === 'templates')?.label).toBe('稿件模板')
  expect(parseKitQuery(null)).toEqual({ open: false, kind: null })
  expect(parseKitQuery('1')).toEqual({ open: true, kind: null })
  expect(parseKitQuery('rules')).toEqual({ open: true, kind: 'rules' })
  expect(parseKitQuery('standards')).toEqual({ open: true, kind: null })
  expect(parseKitQuery('templates')).toEqual({ open: true, kind: 'templates' })
  expect(parseKitQuery('positioning')).toEqual({ open: true, kind: 'positioning' })
})