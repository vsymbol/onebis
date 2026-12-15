import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test, expect } from 'vitest'

const script = path.resolve(import.meta.dirname, '../../scripts/migrate-stages.mjs')

function migrateRoot(root: string, apply: boolean): string {
  const result = spawnSync(process.execPath, [script, root, ...(apply ? ['--apply'] : [])], { encoding: 'utf8' })
  expect(result.status, result.stderr).toBe(0)
  return result.stdout
}

function seed(root: string): void {
  const dir = path.join(root, 'wechat', 'items', '03')
  mkdirSync(path.join(dir, 'stages', '01-定题与取证'), { recursive: true })
  mkdirSync(path.join(dir, 'stages', '02-成文'), { recursive: true })
  mkdirSync(path.join(dir, 'assets'), { recursive: true })
  const content = '{"id":"03","title":"原标题","blocks":[]}\n'
  writeFileSync(path.join(dir, 'content.json'), content)
  writeFileSync(path.join(dir, 'stages', '02-成文', 'draft.json'), '{"id":"03","title":"旧草稿"}\n')
  writeFileSync(path.join(dir, 'stages', '01-定题与取证', 'brief.md'), '# 题目\n')
  writeFileSync(path.join(dir, 'review.md'), '# 审校\n')
  writeFileSync(path.join(dir, 'item.json'), `${JSON.stringify({
    channel: 'wechat',
    id: '03',
    title: '原标题',
    status: 'approved',
    pipelineStage: '02',
    contentKind: 'text',
    revision: 'abc',
    ship: {},
  })}\n`)
  writeFileSync(path.join(dir, 'assets', 'cover.png'), 'png')
}

test('迁移保留正文，搬走工件，并可重复执行', () => {
  const root = mkdtempSync(path.join(os.tmpdir(), 'onebis-stages-'))
  try {
    seed(root)
    const content = readFileSync(path.join(root, 'wechat', 'items', '03', 'content.json'), 'utf8')
    const preview = migrateRoot(root, false)
    expect(preview.includes('将处理 wechat/03')).toBe(true)
    expect(existsSync(path.join(root, 'wechat', 'items', '03', 'stages'))).toBe(true)

    migrateRoot(root, true)
    const dir = path.join(root, 'wechat', 'items', '03')
    expect(readFileSync(path.join(dir, 'content.json'), 'utf8')).toBe(content)
    expect(readFileSync(path.join(dir, 'notes', 'brief.md'), 'utf8')).toMatch(/题目/)
    expect(readFileSync(path.join(dir, 'notes', 'draft.snapshot.json'), 'utf8')).toMatch(/旧草稿/)
    expect(readFileSync(path.join(dir, 'review', 'review.md'), 'utf8')).toMatch(/审校/)
    expect(existsSync(path.join(dir, 'stages'))).toBe(false)
    expect(existsSync(path.join(dir, 'review.md'))).toBe(false)
    expect(existsSync(path.join(dir, 'assets', 'cover.png'))).toBe(true)
    const meta = JSON.parse(readFileSync(path.join(dir, 'item.json'), 'utf8')) as {
      stage: string
      contentType: string
      pipelineStage?: string
      status?: string
      revision: string
    }
    expect(meta.stage).toBe('review')
    expect(meta.contentType).toBe('article')
    expect(meta.revision).toBe('abc')
    expect(meta.pipelineStage).toBeUndefined()
    expect(meta.status).toBeUndefined()
    expect(migrateRoot(root, true).includes('跳过 wechat/03')).toBe(true)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
