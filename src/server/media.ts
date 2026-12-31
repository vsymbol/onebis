import { createReadStream, createWriteStream, renameSync, rmSync, statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import { requestPath } from '../http.ts'
import {
  MAX_VIDEO_BYTES,
  MediaAssetError,
  isSafeAssetFileName,
  prepareMediaUpload,
  resolveMediaAsset,
  type MediaContentRoot,
} from '../core/mediaAssets.ts'

const JSON_TYPE = 'application/json; charset=utf-8'
const UPLOAD_ROUTE = /^\/api\/media\/([^/]+)\/([^/]+)\/(video|image)$/
const READ_ROUTE = /^\/media\/([^/]+)\/([^/]+)\/assets\/([^/]+)$/

const VIDEO_CONTENT_TYPES = new Set(['video/mp4', 'video/webm', 'video/quicktime'])
const VIDEO_EXTENSIONS = new Set(['mp4', 'webm', 'mov'])
const IMAGE_CONTENT_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])
const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'gif'])
const MAX_IMAGE_BYTES = 20 * 1024 ** 2

function decodePart(value: string): string {
  try {
    return decodeURIComponent(value)
  } catch {
    throw new MediaAssetError(400, '网址编码无效')
  }
}

function errorMessage(error: unknown): string {
  if (error instanceof MediaAssetError) return error.message
  if (error instanceof Error && error.message) return error.message
  return '媒体文件处理失败，请重试'
}

function sendJson(res: ServerResponse, status: number, error: string): void {
  if (res.headersSent || res.writableEnded || res.destroyed) return
  res.statusCode = status
  res.setHeader('content-type', JSON_TYPE)
  res.setHeader('cache-control', 'no-store')
  res.setHeader('content-length', Buffer.byteLength(JSON.stringify({ error })))
  res.end(JSON.stringify({ error }))
}

function sendMethodNotAllowed(res: ServerResponse, allow: string): void {
  res.setHeader('allow', allow)
  sendJson(res, 405, '不支持这个请求方式')
}

function requestContentType(req: IncomingMessage): string {
  const rawType = req.headers['content-type']
  return (Array.isArray(rawType) ? rawType[0] : rawType ?? '').split(';', 1)[0]?.trim().toLowerCase() ?? ''
}

function assertUploadContentType(req: IncomingMessage, kind: 'video' | 'image'): void {
  const contentType = requestContentType(req)
  const allowed = kind === 'video' ? VIDEO_CONTENT_TYPES : IMAGE_CONTENT_TYPES
  if (!allowed.has(contentType)) {
    throw new MediaAssetError(415, kind === 'video' ? '请上传 MP4、WebM 或 MOV 格式的视频' : '请上传 PNG、JPEG、WebP 或 GIF 格式的图片')
  }
}

function uploadName(req: IncomingMessage, kind: 'video' | 'image'): string {
  const rawName = req.headers['x-file-name']
  const headerName = Array.isArray(rawName) ? rawName[0] : rawName
  if (!headerName) throw new MediaAssetError(400, '请求缺少 x-file-name 文件头')
  let fileName: string
  try {
    fileName = decodeURIComponent(headerName)
  } catch {
    throw new MediaAssetError(400, 'x-file-name 文件头的编码无效')
  }
  if (!isSafeAssetFileName(fileName)) throw new MediaAssetError(400, '文件名无效或包含路径')
  const extension = path.extname(fileName).slice(1).toLowerCase()
  const allowed = kind === 'video' ? VIDEO_EXTENSIONS : IMAGE_EXTENSIONS
  if (!allowed.has(extension)) {
    throw new MediaAssetError(415, kind === 'video' ? '请选择 MP4、WebM 或 MOV 格式的视频文件' : '请选择 PNG、JPEG、WebP 或 GIF 格式的图片文件')
  }
  return fileName
}

async function writeUpload(
  req: IncomingMessage,
  temporary: string,
  maxBytes: number,
  tooLargeMessage: string,
): Promise<number> {
  const declared = Number(req.headers['content-length'] ?? 0)
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new MediaAssetError(413, tooLargeMessage)
  }

  return new Promise<number>((resolve, reject) => {
    const output = createWriteStream(temporary, { flags: 'wx', mode: 0o600 })
    let bytes = 0
    let settled = false

    const cleanup = () => {
      req.unpipe(output)
      output.destroy()
      req.resume()
      rmSync(temporary, { force: true })
    }
    const fail = (error: unknown) => {
      if (settled) return
      settled = true
      cleanup()
      reject(error)
    }

    req.on('data', (chunk: Buffer) => {
      bytes += chunk.length
      if (bytes > maxBytes) {
        fail(new MediaAssetError(413, tooLargeMessage))
      }
    })
    req.on('aborted', () => fail(new MediaAssetError(400, '上传已中断，请重新选择文件')))
    req.on('error', fail)
    output.on('error', fail)
    output.on('finish', () => {
      if (settled) return
      settled = true
      resolve(bytes)
    })
    req.pipe(output)
  })
}

async function handleUpload(
  req: IncomingMessage,
  res: ServerResponse,
  channel: string,
  id: string,
  kind: 'video' | 'image',
  options: MediaContentRoot,
): Promise<void> {
  assertUploadContentType(req, kind)
  const file = uploadName(req, kind)
  const target = prepareMediaUpload(channel, id, file, options)
  const temporary = path.join(target.assetsDir, `.${process.pid}-${Date.now()}-${Math.random().toString(16).slice(2)}.tmp`)
  let renamed = false
  try {
    const maxBytes = kind === 'video' ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES
    const size = await writeUpload(req, temporary, maxBytes, kind === 'video' ? '视频大小不能超过 2 GiB，请压缩后重新上传' : '图片大小不能超过 20 MiB，请压缩后重新上传')
    renameSync(temporary, target.abs)
    renamed = true
    res.statusCode = 200
    res.setHeader('content-type', JSON_TYPE)
    res.setHeader('cache-control', 'no-store')
    res.end(JSON.stringify({ file: target.file, path: target.path, size }))
  } finally {
    if (!renamed) rmSync(temporary, { force: true })
  }
}

function parseRange(raw: string, size: number): { start: number; end: number } | null | 'invalid' {
  if (!raw) return null
  const match = /^bytes=(\d*)-(\d*)$/.exec(raw.trim())
  if (!match || (match[1] === '' && match[2] === '')) return 'invalid'
  if (raw.includes(',')) return 'invalid'

  let start: number
  let end: number
  if (match[1] === '') {
    const suffix = Number(match[2])
    if (!Number.isSafeInteger(suffix) || suffix <= 0) return 'invalid'
    if (size === 0) return 'invalid'
    start = Math.max(size - suffix, 0)
    end = size - 1
  } else {
    start = Number(match[1])
    end = match[2] === '' ? size - 1 : Number(match[2])
    if (!Number.isSafeInteger(start) || !Number.isSafeInteger(end)) return 'invalid'
    if (end < start) return 'invalid'
    end = Math.min(end, size - 1)
  }
  if (start < 0 || start >= size || end < start) return 'invalid'
  return { start, end }
}

export function assetMime(file: string): string {
  const extension = path.extname(file).toLowerCase()
  const types: Record<string, string> = {
    '.mp4': 'video/mp4',
    '.webm': 'video/webm',
    '.mov': 'video/quicktime',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.gif': 'image/gif',
    '.webp': 'image/webp',
    '.svg': 'image/svg+xml; charset=utf-8',
    '.mp3': 'audio/mpeg',
    '.wav': 'audio/wav',
    '.m4a': 'audio/mp4',
  }
  return types[extension] ?? 'application/octet-stream'
}

function handleRead(
  req: IncomingMessage,
  res: ServerResponse,
  channel: string,
  id: string,
  file: string,
  options: MediaContentRoot,
): void {
  const asset = resolveMediaAsset(channel, id, file, options)
  const info = statSync(asset.abs)
  const size = info.size
  const method = req.method ?? 'GET'
  res.setHeader('content-type', assetMime(asset.file))
  res.setHeader('cache-control', 'no-cache')
  res.setHeader('accept-ranges', 'bytes')
  const etag = `W/"${size.toString(16)}-${Math.trunc(info.mtimeMs).toString(16)}"`
  res.setHeader('etag', etag)
  res.setHeader('last-modified', info.mtime.toUTCString())

  const range = parseRange(req.headers.range ?? '', size)
  if (range === 'invalid') {
    res.statusCode = 416
    res.setHeader('content-range', `bytes */${size}`)
    res.setHeader('content-length', '0')
    res.end()
    return
  }

  const noneMatch = req.headers['if-none-match']
  if (!range && typeof noneMatch === 'string' && noneMatch.split(',').some((tag) => tag.trim() === etag)) {
    res.statusCode = 304
    res.end()
    return
  }

  if (range) {
    const length = range.end - range.start + 1
    res.statusCode = 206
    res.setHeader('content-range', `bytes ${range.start}-${range.end}/${size}`)
    res.setHeader('content-length', length)
    if (method === 'HEAD') {
      res.end()
      return
    }
    const stream = createReadStream(asset.abs, { start: range.start, end: range.end })
    stream.on('error', () => {
      if (!res.headersSent) sendJson(res, 500, '媒体文件读取失败，请重试')
      else res.destroy()
    })
    res.on('close', () => stream.destroy())
    stream.pipe(res)
    return
  }

  res.statusCode = 200
  res.setHeader('content-length', size)
  if (method === 'HEAD') {
    res.end()
    return
  }
  const stream = createReadStream(asset.abs)
  stream.on('error', () => {
    if (!res.headersSent) sendJson(res, 500, '媒体文件读取失败，请重试')
    else res.destroy()
  })
  res.on('close', () => stream.destroy())
  stream.pipe(res)
}

/** 返回 true 表示路径属于媒体接口；无法解析的路径也在这里给出 JSON 错误。 */
export function handleMediaRequest(
  req: IncomingMessage,
  res: ServerResponse,
  options: MediaContentRoot = {},
): boolean {
  let p: string
  try {
    p = requestPath(new URL(req.url ?? '/', 'http://127.0.0.1'))
  } catch {
    sendJson(res, 400, '请求地址无效')
    return true
  }

  const upload = p.match(UPLOAD_ROUTE)
  const read = p.match(READ_ROUTE)
  if (!upload && !read) return false
  const method = req.method ?? 'GET'

  void (async () => {
    try {
      if (upload) {
        if (method !== 'POST') {
          sendMethodNotAllowed(res, 'POST')
          req.resume()
          return
        }
        await handleUpload(
          req,
          res,
          decodePart(upload[1] ?? ''),
          decodePart(upload[2] ?? ''),
          upload[3] as 'video' | 'image',
          options,
        )
        return
      }
      if (method !== 'GET' && method !== 'HEAD') {
        sendMethodNotAllowed(res, 'GET, HEAD')
        req.resume()
        return
      }
      handleRead(
        req,
        res,
        decodePart(read?.[1] ?? ''),
        decodePart(read?.[2] ?? ''),
        decodePart(read?.[3] ?? ''),
        options,
      )
    } catch (error) {
      if (!res.headersSent) {
        const missingAfterDelete = (error as NodeJS.ErrnoException).code === 'ENOENT' && req.method === 'POST'
        const status = error instanceof MediaAssetError ? error.status : missingAfterDelete ? 404 : 500
        sendJson(res, status, status === 500 ? '媒体请求失败' : missingAfterDelete ? '未找到这篇稿件，可能已被删除' : errorMessage(error))
      } else {
        res.destroy()
      }
      if (method === 'POST' && !req.destroyed) req.resume()
    }
  })()
  return true
}
