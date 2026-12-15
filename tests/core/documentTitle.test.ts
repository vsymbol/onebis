import { expect, test } from 'vitest'
import { nextDocumentTitle, untitledDocumentTitle } from '../../src/core/documentTitle.ts'

test('第一篇用基础名，不从 1 起编', () => {
  expect(nextDocumentTitle([], '未命名')).toBe('未命名')
  expect(nextDocumentTitle(['发布说明'], '未命名')).toBe('未命名')
  expect(nextDocumentTitle(['未命名 2'], '未命名')).toBe('未命名')
})

test('基础名占用后补最小的空号', () => {
  expect(nextDocumentTitle(['未命名'], '未命名')).toBe('未命名 2')
  expect(nextDocumentTitle(['未命名', '未命名 2'], '未命名')).toBe('未命名 3')
  expect(nextDocumentTitle(['未命名', '未命名 3'], '未命名')).toBe('未命名 2')
})

test('比较时去掉首尾空白，不把没有空格的写法当成同一标题', () => {
  expect(nextDocumentTitle(['  未命名  '], '未命名')).toBe('未命名 2')
  expect(nextDocumentTitle(['未命名2'], '未命名')).toBe('未命名')
  expect(nextDocumentTitle(['未命名', '未命名2'], '未命名')).toBe('未命名 2')
})

test('英文基础名是 Untitled', () => {
  expect(untitledDocumentTitle('zh')).toBe('未命名')
  expect(untitledDocumentTitle('en')).toBe('Untitled')
  expect(nextDocumentTitle(['Untitled'], 'Untitled')).toBe('Untitled 2')
})
