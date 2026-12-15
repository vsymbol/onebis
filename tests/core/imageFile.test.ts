import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { describe, expect, test } from 'vitest'
import { readImagePixelSize } from '../../src/core/imageFile.ts'

function png(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(24)
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82])
  bytes.writeUInt32BE(width, 16)
  bytes.writeUInt32BE(height, 20)
  return bytes
}

describe('readImagePixelSize', () => {
  test('只读文件头，缺文件或非图片没有尺寸', () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'onebis-image-'))
    try {
      const file = path.join(dir, 'a.png')
      writeFileSync(file, png(1080, 1440))
      expect(readImagePixelSize(file, 'a.png')).toEqual({ width: 1080, height: 1440 })
      expect(readImagePixelSize(file, '山丘-头身.png')).toEqual({ width: 1080, height: 1440 })
      expect(readImagePixelSize(path.join(dir, 'missing.png'), 'missing.png')).toBeUndefined()
      expect(readImagePixelSize(file, 'a.gif')).toBeUndefined()
      expect(readImagePixelSize(file, '../a.png')).toBeUndefined()
    } finally {
      rmSync(dir, { recursive: true, force: true })
    }
  })
})
