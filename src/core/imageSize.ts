export type ImagePixelSize = { width: number; height: number }

/** 从文件头读出像素宽高，供 img 的 width/height 在解码前占住比例。 */
export function imagePixelSize(name: string, bytes: Uint8Array): ImagePixelSize | null {
  const ext = name.split('.').pop()?.toLowerCase()
  if (ext === 'png') return pngSize(bytes)
  if (ext === 'jpg' || ext === 'jpeg') return jpegSize(bytes)
  if (ext === 'svg') return svgSize(bytes)
  return null
}

function readU32(bytes: Uint8Array, offset: number): number {
  return ((bytes[offset]! << 24) | (bytes[offset + 1]! << 16) | (bytes[offset + 2]! << 8) | bytes[offset + 3]!) >>> 0
}

function box(width: number, height: number): ImagePixelSize | null {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) return null
  return { width, height }
}

function pngSize(bytes: Uint8Array): ImagePixelSize | null {
  const signature = [137, 80, 78, 71, 13, 10, 26, 10]
  if (bytes.length < 24) return null
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[i] !== signature[i]) return null
  }
  if (bytes[12] !== 73 || bytes[13] !== 72 || bytes[14] !== 68 || bytes[15] !== 82) return null
  return box(readU32(bytes, 16), readU32(bytes, 20))
}

function jpegSize(bytes: Uint8Array): ImagePixelSize | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  let offset = 2
  while (offset + 8 < bytes.length) {
    if (bytes[offset] !== 0xff) return null
    while (bytes[offset] === 0xff) offset += 1
    const marker = bytes[offset]
    if (marker === undefined) return null
    offset += 1
    if (marker === 0xd9 || marker === 0xda) return null
    if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) continue
    const length = ((bytes[offset] ?? 0) << 8) | (bytes[offset + 1] ?? 0)
    if (length < 2 || offset + length > bytes.length) return null
    if (marker >= 0xc0 && marker <= 0xc2) {
      const height = ((bytes[offset + 3] ?? 0) << 8) | (bytes[offset + 4] ?? 0)
      const width = ((bytes[offset + 5] ?? 0) << 8) | (bytes[offset + 6] ?? 0)
      return box(width, height)
    }
    offset += length
  }
  return null
}

function svgSize(bytes: Uint8Array): ImagePixelSize | null {
  const root = new TextDecoder().decode(bytes).match(/<svg\b[^>]*>/i)?.[0]
  if (!root) return null
  const viewBox = root.match(
    /\bviewBox\s*=\s*["']\s*[-+\d.eE]+\s+[-+\d.eE]+\s+([-+]?\d*\.?\d+(?:e[-+]?\d+)?)\s+([-+]?\d*\.?\d+(?:e[-+]?\d+)?)["']/i,
  )
  if (!viewBox) return null
  return box(Math.round(Number(viewBox[1])), Math.round(Number(viewBox[2])))
}
