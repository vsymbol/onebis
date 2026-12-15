import { closeSync, existsSync, openSync, readFileSync, readSync } from 'node:fs'
import { imagePixelSize, type ImagePixelSize } from './imageSize.ts'

const IMAGE_EXT = /\.(svg|png|jpe?g)$/i

function imagePrefix(abs: string, file: string): Uint8Array {
  const ext = file.split('.').pop()?.toLowerCase()
  const limit = ext === 'png' ? 32 : ext === 'svg' ? 8192 : 65536
  const fd = openSync(abs, 'r')
  try {
    const buf = Buffer.alloc(limit)
    const n = readSync(fd, buf, 0, limit, 0)
    return buf.subarray(0, n)
  } finally {
    closeSync(fd)
  }
}

/** 先读文件头。只有文件比这次读到的更长、头里又没有尺寸时，才读整个文件。 */
export function readImagePixelSize(abs: string, file: string): ImagePixelSize | undefined {
  if (file.includes('/') || file.includes('\\') || !IMAGE_EXT.test(file) || !existsSync(abs)) return
  const ext = file.split('.').pop()?.toLowerCase()
  const prefix = imagePrefix(abs, file)
  const fromPrefix = imagePixelSize(file, prefix)
  if (fromPrefix) return fromPrefix
  const cap = ext === 'png' ? 32 : ext === 'svg' ? 8192 : 65536
  if (prefix.length < cap) return
  return imagePixelSize(file, readFileSync(abs)) ?? undefined
}
