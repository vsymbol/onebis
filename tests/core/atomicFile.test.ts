import * as fs from 'node:fs'
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, expect, test } from 'vitest'
import { writeFileAtomic, type AtomicFileSystem } from '../../src/core/atomicFile.ts'

const dirs: string[] = []
afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function tempFile(): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'onebis-atomic-'))
  dirs.push(dir)
  const file = path.join(dir, 'content.json')
  writeFileSync(file, '{"version":"old"}\n')
  return file
}

test('原子写入完整替换目标，并清理临时文件', () => {
  const file = tempFile()
  writeFileAtomic(file, '{"version":"new"}\n')
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ version: 'new' })
  expect(readdirSync(path.dirname(file)).filter((name) => name.endsWith('.tmp'))).toEqual([])
})

test('临时文件写入失败时保留上一份完整内容', () => {
  const file = tempFile()
  const failing: AtomicFileSystem = {
    ...fs,
    writeFileSync(fd, data) {
      if (typeof fd === 'number') throw new Error('disk full')
      fs.writeFileSync(fd, data)
    },
  }
  expect(() => writeFileAtomic(file, '{"version":"new"}\n', undefined, failing)).toThrow('disk full')
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ version: 'old' })
  expect(readdirSync(path.dirname(file)).filter((name) => name.endsWith('.tmp'))).toEqual([])
})

test('rename 失败时保留旧文件并删除临时文件', () => {
  const file = tempFile()
  const failing: AtomicFileSystem = {
    ...fs,
    renameSync() { throw new Error('rename denied') },
  }
  expect(() => writeFileAtomic(file, '{"version":"new"}\n', undefined, failing)).toThrow('rename denied')
  expect(JSON.parse(readFileSync(file, 'utf8'))).toEqual({ version: 'old' })
  expect(readdirSync(path.dirname(file)).filter((name) => name.endsWith('.tmp'))).toEqual([])
})
