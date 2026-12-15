import { test, expect } from 'vitest';
import {
  applyListWidth,
  applyPreviewWidth,
  clampListWidth,
  LIST_WIDTH_DEFAULT,
  LIST_WIDTH_KEY,
  LIST_WIDTH_MAX,
  LIST_WIDTH_MIN,
  parseListWidth,
  persistListWidth,
  persistPreviewWidth,
  PREVIEW_WIDTH_KEY,
} from '../../web/src/lib/listWidth.ts'

function useLocalStorage() {
  const values = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    },
  })
  return () => delete (globalThis as { localStorage?: unknown }).localStorage
}

test('列表宽度夹在 200 到 400', () => {
  expect(clampListWidth(199)).toBe(LIST_WIDTH_MIN)
  expect(clampListWidth(401)).toBe(LIST_WIDTH_MAX)
  expect(clampListWidth(280.4)).toBe(280)
  expect(parseListWidth(null)).toBe(LIST_WIDTH_DEFAULT)
  expect(parseListWidth('abc')).toBe(LIST_WIDTH_DEFAULT)
  expect(parseListWidth('50')).toBe(LIST_WIDTH_MIN)
  expect(parseListWidth('320')).toBe(320)
})

test('拖拽期间只写 CSS 变量，pointerup 才落 localStorage', () => {
  const restore = useLocalStorage()
  try {
    applyListWidth(340)
    applyPreviewWidth(480)
    expect(localStorage.getItem(LIST_WIDTH_KEY)).toBeNull()
    expect(localStorage.getItem(PREVIEW_WIDTH_KEY)).toBeNull()
    persistListWidth(340)
    persistPreviewWidth(480)
    expect(localStorage.getItem(LIST_WIDTH_KEY)).toBe('340')
    expect(localStorage.getItem(PREVIEW_WIDTH_KEY)).toBe('480')
  } finally {
    restore()
  }
})
