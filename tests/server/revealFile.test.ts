import { test, expect, vi } from 'vitest'

vi.mock('../../src/core/revealFile.ts', () => ({ revealFile: vi.fn() }))

import { revealFile } from '../../src/core/revealFile.ts'
import { handleApi } from '../../src/server/api.ts'

function post(body: unknown) {
  return handleApi(new URL('/api/reveal-file', 'http://127.0.0.1'), { method: 'POST', body: JSON.stringify(body) })
}

test('打开图片所在位置前校验参数和素材', () => {
  expect(post({})?.status).toBe(400)
  expect(post({ channel: 'xiaohongshu', id: '01', file: '../escape.png' })?.status).toBe(404)
  expect(post({ channel: '../escape', id: '01', file: '01-1.png' })?.status).toBe(404)
  expect(post({ channel: 'xiaohongshu', id: 'missing', file: '01-1.png' })?.status).toBe(404)
  expect(revealFile).not.toHaveBeenCalled()
})

test('打开已存在的配图时交给系统文件管理器', () => {
  const result = post({ channel: 'xiaohongshu', id: '01', file: '01-1.png' })
  expect(result?.status).toBe(200)
  expect(revealFile).toHaveBeenCalledWith(expect.stringMatching(/xiaohongshu[/\\]items[/\\]01[/\\]assets[/\\]01-1\.png$/))
})