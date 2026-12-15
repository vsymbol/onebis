import { describe, expect, test } from 'vitest'
import { imagePixelSize } from '../../src/core/imageSize.ts'

function png(width: number, height: number): Uint8Array {
  const bytes = new Uint8Array(24)
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82])
  bytes[16] = (width >>> 24) & 255
  bytes[17] = (width >>> 16) & 255
  bytes[18] = (width >>> 8) & 255
  bytes[19] = width & 255
  bytes[20] = (height >>> 24) & 255
  bytes[21] = (height >>> 16) & 255
  bytes[22] = (height >>> 8) & 255
  bytes[23] = height & 255
  return bytes
}

describe('imagePixelSize', () => {
  test('读取 PNG、JPEG 和 SVG 根 viewBox', () => {
    expect(imagePixelSize('a.png', png(1152, 864))).toEqual({ width: 1152, height: 864 })
    const jpeg = Uint8Array.from([
      0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x03, 0x60, 0x05, 0xa0, 0x03, 0x01,
      0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00, 0xff, 0xd9,
    ])
    expect(imagePixelSize('a.jpg', jpeg)).toEqual({ width: 1440, height: 864 })
    const svg = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 460"><marker viewBox="0 0 10 10"></marker></svg>',
    )
    expect(imagePixelSize('a.svg', svg)).toEqual({ width: 720, height: 460 })
  })

  test('文件头对不上时不给出尺寸', () => {
    expect(imagePixelSize('a.png', new Uint8Array([1, 2, 3]))).toBeNull()
    expect(imagePixelSize('a.gif', png(1, 1))).toBeNull()
  })
})
