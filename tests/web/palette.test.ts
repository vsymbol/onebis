import { test, expect } from 'vitest';
import { listKeyDirection, nextListId } from '../../web/src/lib/listKeys.ts'
import { isPaletteToggle, paletteQueryHit } from '../../web/src/lib/palette.ts'

test('⌘K 或 Ctrl+K 打开面板', () => {
  expect(isPaletteToggle({ key: 'k', metaKey: true, ctrlKey: false })).toBe(true)
  expect(isPaletteToggle({ key: 'K', metaKey: false, ctrlKey: true })).toBe(true)
  expect(isPaletteToggle({ key: 'k', metaKey: false, ctrlKey: false })).toBe(false)
  expect(isPaletteToggle({ key: 'Escape', metaKey: true, ctrlKey: false })).toBe(false)
})

test('过滤看标题和提示', () => {
  expect(paletteQueryHit('公众号', '/wechat', '')).toBe(true)
  expect(paletteQueryHit('公众号', '/wechat', '公众')).toBe(true)
  expect(paletteQueryHit('支付', '/wechat/articles/01', '01')).toBe(true)
  expect(paletteQueryHit('支付', '/wechat/articles/01', '抖音')).toBe(false)
})

test('列表 j/k 走相邻项', () => {
  expect(listKeyDirection({ key: 'j', metaKey: false, ctrlKey: false, altKey: false })).toBe(1)
  expect(listKeyDirection({ key: 'k', metaKey: false, ctrlKey: false, altKey: false })).toBe(-1)
  expect(listKeyDirection({ key: 'k', metaKey: true, ctrlKey: false, altKey: false })).toBe(0)
  expect(listKeyDirection({ key: 'k', metaKey: false, ctrlKey: true, altKey: false })).toBe(0)
  expect(nextListId(['a', 'b', 'c'], 'b', 1)).toBe('c')
  expect(nextListId(['a', 'b', 'c'], 'a', -1)).toBe('a')
  expect(nextListId(['a', 'b'], undefined, 1)).toBe('a')
})
