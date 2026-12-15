import { test, expect } from 'vitest';
import { mkdir, mkdtemp, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { runCli } from '../src/cli.ts'

test('lint 对含微信号的文件返回 1', async () => {
  const dir = await mkdtemp(path.join(tmpdir(), 'mkt-'))
  const file = path.join(dir, '01', 'content.json')
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(
    file,
    JSON.stringify({
      id: '01',
      title: '切到后台，不是退出',
      status: 'draft',
      cover: { art: 'cover.png' },
      blocks: [{ type: 'paragraph', text: '有问题加我微信 abcde' }],
    }),
    'utf8',
  )
  expect(runCli(['lint', file])).toBe(1)
})

test('CLI 只支持 lint', () => {
  expect(runCli(['topic', 'x.json'])).toBe(2)
})
