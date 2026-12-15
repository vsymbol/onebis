import { test, expect } from 'vitest';
import { publishedAtForStatus } from '../../src/core/topic.ts'

test('标成发布时补当天，已有日期则保留，改回则清空', () => {
  expect(publishedAtForStatus('published', null, '2026-09-02')).toBe('2026-09-02')
  expect(publishedAtForStatus('published', '', '2026-09-02')).toBe('2026-09-02')
  expect(publishedAtForStatus('published', '2026-08-31', '2026-09-02')).toBe('2026-08-31')
  expect(publishedAtForStatus('draft', '2026-08-31', '2026-09-02')).toBe(null)
})

