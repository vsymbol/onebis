import { test, expect } from 'vitest';
import { writeFieldPreferenceKey } from '../../src/core/preview.ts'
import { defaultWriteSchemeIds } from '../../src/llm/schemes.ts'
import {
  readWriteSchemeIds,
  rememberWriteSchemeIds,
  resetWriteSchemeIds,
} from '../../web/src/lib/llmWritePreferences.ts'

function useLocalStorage() {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const values = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    },
  })
  return () => {
    if (previous) {
      Object.defineProperty(globalThis, 'localStorage', previous)
    } else {
      delete (globalThis as { localStorage?: unknown }).localStorage
    }
  }
}

test('按排版类型记录上次执行的写作方式', () => {
  const restore = useLocalStorage()
  try {
    expect(readWriteSchemeIds('标题')).toEqual(defaultWriteSchemeIds())

    rememberWriteSchemeIds('标题', ['shorten', 'explain', 'shorten', 'unknown'])
    rememberWriteSchemeIds('摘要', ['plain'])

    expect(readWriteSchemeIds('标题')).toEqual(['shorten', 'explain'])
    expect(readWriteSchemeIds('摘要')).toEqual(['plain'])
    expect(readWriteSchemeIds('段落')).toEqual(defaultWriteSchemeIds())
  } finally {
    restore()
  }
})

test('恢复某种排版类型的默认写作方式时不影响其他类型', () => {
  const restore = useLocalStorage()
  try {
    rememberWriteSchemeIds('标题', ['shorten'])
    rememberWriteSchemeIds('摘要', ['plain'])

    resetWriteSchemeIds('标题')

    expect(readWriteSchemeIds('标题')).toEqual(defaultWriteSchemeIds())
    expect(readWriteSchemeIds('摘要')).toEqual(['plain'])
  } finally {
    restore()
  }
})

test('排版显示名称映射到稳定的偏好键', () => {
  expect(writeFieldPreferenceKey('段落')).toBe('body.paragraph')
  expect(writeFieldPreferenceKey('步骤 2')).toBe('body.steps')
  expect(writeFieldPreferenceKey('场景')).toBe('body.scene')
  expect(writeFieldPreferenceKey('对照项')).toBe('body.compare-item')
})
