import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect } from 'vitest';
import { appendUsage, readUsage, tokensPerSec, usageView, usageWindowLabel } from '../../src/llm/usage.ts'

test('用生成字数和耗时计算每秒 token', () => {
  expect(tokensPerSec(40, 2000)).toBe(20)
  expect(tokensPerSec(0, 2000)).toBe(null)
  expect(tokensPerSec(10, 0)).toBe(null)
  expect(tokensPerSec(12, 50)).toBe(null)
  expect((tokensPerSec(12, 100) ?? 0) > 100).toBeTruthy()
})

test('本会话合计请求、token 和最近一次写出', () => {
  const noon = new Date(2026, 8, 10, 12, 0).getTime()
  const opened = new Date(2026, 8, 10, 9, 0).getTime()
  expect(usageView(
    [
      { at: 1, promptTokens: 10, completionTokens: 20, durationMs: 1000 },
      { at: 2, promptTokens: 5, completionTokens: 40, durationMs: 2000 },
    ],
    noon,
    opened,
  )).toEqual({
    window: usageWindowLabel(1, noon),
    requests: 2,
    promptTokens: 15,
    completionTokens: 60,
    last: { tokensPerSec: 20, durationMs: 2000 },
  })
  expect(usageView([], noon, opened)).toEqual({
    window: '09:00 至今',
    requests: 0,
    promptTokens: 0,
    completionTokens: 0,
    last: null,
  })
  expect(
    usageView([{ at: 3, promptTokens: 1, completionTokens: 12, durationMs: 8 }], noon, opened)
  ).toEqual({
    window: usageWindowLabel(3, noon),
    requests: 1,
    promptTokens: 1,
    completionTokens: 12,
    last: null,
  })
})

test('用量标题写成具体起止时间', () => {
  const sameDay = new Date(2026, 8, 10, 11, 32).getTime()
  const noon = new Date(2026, 8, 10, 12, 0).getTime()
  expect(usageWindowLabel(sameDay, noon)).toBe('11:32 至今')
  expect(usageWindowLabel(new Date(2026, 8, 9, 23, 10).getTime(), noon)).toBe('昨天 23:10 至今')
  expect(usageWindowLabel(new Date(2026, 8, 1, 8, 5).getTime(), noon)).toBe('9 月 1 日 08:05 至今')
  expect(usageWindowLabel(new Date(2025, 11, 31, 23, 50).getTime(), noon)).toBe('2025 年 12 月 31 日 23:50 至今')
})

test('有记录时窗格从最早一条起算，无记录时用打开时刻', () => {
  const opened = new Date(2026, 8, 10, 9, 0).getTime()
  const first = new Date(2026, 8, 10, 11, 32).getTime()
  const noon = new Date(2026, 8, 10, 12, 0).getTime()
  expect(usageView([], noon, opened).window).toBe('09:00 至今')
  expect(
    usageView([{ at: first, promptTokens: 10, completionTokens: 20, durationMs: 1000 }], noon, opened).window
  ).toBe('11:32 至今')
})

test('用量按行追加到本机文件', () => {
  const dir = mkdtempSync(join(tmpdir(), 'onebis-llm-usage-'))
  const file = join(dir, 'usage.jsonl')
  try {
    appendUsage(file, { at: 1, promptTokens: 3, completionTokens: 7, durationMs: 500 })
    appendUsage(file, { at: 2, promptTokens: 1, completionTokens: 2, durationMs: 250 })
    const rows = readUsage(file)
    expect(rows.length).toBe(2)
    expect(rows[1]?.completionTokens).toBe(2)
    expect(readFileSync(file, 'utf8')).toMatch(/\n$/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
