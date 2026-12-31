import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs'
import { createServer, type Server } from 'node:http'
import type { AddressInfo } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, beforeEach, expect, test } from 'vitest'
import { handleMediaRequest } from '../../src/server/media.ts'
import { listenDesk } from '../../src/server/desk.ts'
import { channelItemsDir } from '../../src/paths.ts'
import { isCoverAssetFileName, isImageAssetFileName, isVideoAssetFileName } from '../../src/core/mediaAssets.ts'

const CHANNEL = 'douyin'
const ID = 'film-01'
const VIDEO_BYTES = Buffer.from('0123456789abcdef')

test('上传与保存共用媒体文件名规则，接受中文和空格并拒绝路径', () => {
  expect(isImageAssetFileName('封面 第一幅.JPG')).toBe(true)
  expect(isCoverAssetFileName('封面.webp')).toBe(true)
  expect(isVideoAssetFileName('成片 最终版.mp4')).toBe(true)
  expect(isImageAssetFileName('封面.gif')).toBe(true)
  expect(isCoverAssetFileName('封面.gif')).toBe(false)
  expect(isVideoAssetFileName('成片.exe')).toBe(false)
  expect(isImageAssetFileName('../cover.png')).toBe(false)
  expect(isVideoAssetFileName('..\\movie.mp4')).toBe(false)
})

let root: string
let itemDir: string
let contentFile: string
let server: Server
let origin: string

beforeEach(async () => {
  root = mkdtempSync(path.join(tmpdir(), 'onebis-media-'))
  itemDir = path.join(root, CHANNEL, 'items', ID)
  mkdirSync(path.join(itemDir, 'assets'), { recursive: true })
  contentFile = path.join(itemDir, 'content.json')
  writeFileSync(contentFile, `${JSON.stringify({ id: ID, title: '媒体测试稿', cut: null })}\n`)
  writeFileSync(
    path.join(itemDir, 'item.json'),
    `${JSON.stringify({ id: ID, channel: CHANNEL, stage: 'draft', revision: 'test' })}\n`,
  )

  server = createServer((req, res) => {
    if (!handleMediaRequest(req, res, { contentRoot: root })) {
      res.statusCode = 404
      res.end()
    }
  })
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  const port = (server.address() as AddressInfo).port
  origin = `http://127.0.0.1:${port}`
})

afterEach(async () => {
  await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
  rmSync(root, { recursive: true, force: true })
})

function uploadUrl(id = ID): string {
  return `${origin}/api/media/${CHANNEL}/${encodeURIComponent(id)}/video`
}

function assetUrl(file: string, id = ID): string {
  return `${origin}/media/${CHANNEL}/${encodeURIComponent(id)}/assets/${encodeURIComponent(file)}`
}

async function upload(
  bytes: Buffer = VIDEO_BYTES,
  headers: Record<string, string> = {},
  id = ID,
): Promise<Response> {
  return fetch(uploadUrl(id), {
    method: 'POST',
    body: new Uint8Array(bytes),
    headers: {
      'content-type': 'video/mp4',
      'x-file-name': 'final.mp4',
      ...headers,
    },
  })
}

test('非法稿件编号、路径穿越和不存在的稿件返回明确错误', async () => {
  const invalidId = await upload(VIDEO_BYTES, {}, '../outside')
  expect(invalidId.status).toBe(400)
  expect(await invalidId.json()).toEqual({ error: '平台或稿件编号无效' })

  const missing = await upload(VIDEO_BYTES, {}, 'missing')
  expect(missing.status).toBe(404)
  expect(await missing.json()).toMatchObject({ error: '未找到这篇稿件' })

  const traversal = await fetch(assetUrl('../content.json'))
  expect(traversal.status).toBe(400)
  expect(await traversal.json()).toMatchObject({ error: '素材文件名无效' })
  expect(existsSync(path.join(root, CHANNEL, 'items', 'content.json'))).toBe(false)

  const escapedName = await upload(VIDEO_BYTES, { 'x-file-name': '../escape.mp4' })
  expect(escapedName.status).toBe(400)
  expect(existsSync(path.join(root, CHANNEL, 'items', 'escape.mp4'))).toBe(false)
})

test('拒绝任意文件和扩展名与类型不一致的上传', async () => {
  const text = await upload(Buffer.from('not video'), {
    'content-type': 'text/plain',
    'x-file-name': 'notes.txt',
  })
  expect(text.status).toBe(415)
  expect(await text.json()).toMatchObject({ error: expect.stringContaining('MP4') })

  const mismatch = await upload(VIDEO_BYTES, {
    'content-type': 'video/mp4',
    'x-file-name': 'payload.txt',
  })
  expect(mismatch.status).toBe(415)
  expect(await mismatch.json()).toMatchObject({ error: '请选择 MP4、WebM 或 MOV 格式的视频文件' })
  expect(readdirSync(path.join(itemDir, 'assets'))).toEqual([])

  const browserMimeFallback = await upload(VIDEO_BYTES, {
    'content-type': 'video/mp4',
    'x-file-name': 'clip.webm',
  })
  expect(browserMimeFallback.status).toBe(200)
})

test('上传只写入该稿 assets，不修改 content.json，并支持 Range 与 HEAD', async () => {
  const before = readFileSync(contentFile, 'utf8')
  rmSync(path.join(itemDir, 'assets'), { recursive: true, force: true })
  const response = await upload()
  expect(response.status).toBe(200)
  const saved = (await response.json()) as { file: string; path: string; size: number }
  expect(saved).toEqual({
    file: 'final.mp4',
    path: `${CHANNEL}/items/${ID}/assets/final.mp4`,
    size: VIDEO_BYTES.length,
  })
  expect(readFileSync(contentFile, 'utf8')).toBe(before)
  expect(readdirSync(path.join(itemDir, 'assets'))).toEqual(['final.mp4'])

  const full = await fetch(assetUrl(saved.file))
  expect(full.status).toBe(200)
  expect(full.headers.get('content-type')).toBe('video/mp4')
  expect(full.headers.get('accept-ranges')).toBe('bytes')
  expect(full.headers.get('cache-control')).toBe('no-cache')
  expect(Number(full.headers.get('content-length'))).toBe(VIDEO_BYTES.length)
  const etag = full.headers.get('etag')
  expect(etag).toBeTruthy()
  expect(full.headers.get('last-modified')).toBeTruthy()
  expect(Buffer.from(await full.arrayBuffer())).toEqual(VIDEO_BYTES)

  const revalidated = await fetch(assetUrl(saved.file), { headers: { 'if-none-match': etag ?? '' } })
  expect(revalidated.status).toBe(304)
  expect(await revalidated.text()).toBe('')

  const range = await fetch(assetUrl(saved.file), { headers: { range: 'bytes=2-5' } })
  expect(range.status).toBe(206)
  expect(range.headers.get('content-range')).toBe(`bytes 2-5/${VIDEO_BYTES.length}`)
  expect(range.headers.get('content-length')).toBe('4')
  expect(await range.text()).toBe('2345')

  const suffix = await fetch(assetUrl(saved.file), { headers: { range: 'bytes=-4' } })
  expect(suffix.status).toBe(206)
  expect(suffix.headers.get('content-range')).toBe(`bytes 12-15/${VIDEO_BYTES.length}`)
  expect(await suffix.text()).toBe('cdef')

  const head = await fetch(assetUrl(saved.file), { method: 'HEAD' })
  expect(head.status).toBe(200)
  expect(head.headers.get('content-length')).toBe(String(VIDEO_BYTES.length))
  expect(await head.text()).toBe('')

  const headRange = await fetch(assetUrl(saved.file), { method: 'HEAD', headers: { range: 'bytes=2-5' } })
  expect(headRange.status).toBe(206)
  expect(headRange.headers.get('content-range')).toBe(`bytes 2-5/${VIDEO_BYTES.length}`)
  expect(headRange.headers.get('content-length')).toBe('4')
  expect(await headRange.text()).toBe('')

  const unsatisfiable = await fetch(assetUrl(saved.file), { headers: { range: 'bytes=99-100' } })
  expect(unsatisfiable.status).toBe(416)
  expect(unsatisfiable.headers.get('content-range')).toBe(`bytes */${VIDEO_BYTES.length}`)
})

test('Vite Desk 中间件直接接收原始字节，并保留本地 Origin 校验', async () => {
  const dir = path.join(channelItemsDir(CHANNEL), ID)
  mkdirSync(path.join(dir, 'assets'), { recursive: true })
  writeFileSync(path.join(dir, 'content.json'), JSON.stringify({ id: ID, title: 'Vite 媒体测试稿' }))
  writeFileSync(path.join(dir, 'item.json'), JSON.stringify({ id: ID, channel: CHANNEL, stage: 'draft' }))
  const desk = await listenDesk(0)
  const base = `http://127.0.0.1:${desk.port}`
  try {
    const denied = await fetch(`${base}/api/media/${CHANNEL}/${ID}/video`, {
      method: 'POST',
      body: new Uint8Array(VIDEO_BYTES),
      headers: { 'content-type': 'video/mp4', 'x-file-name': 'vite.mp4' },
    })
    expect(denied.status).toBe(403)
    await denied.arrayBuffer()

    const uploaded = await fetch(`${base}/api/media/${CHANNEL}/${ID}/video`, {
      method: 'POST',
      body: new Uint8Array(VIDEO_BYTES),
      headers: {
        origin: base,
        'content-type': 'video/mp4',
        'x-file-name': encodeURIComponent('vite.mp4'),
      },
    })
    expect(uploaded.status).toBe(200)
    const saved = (await uploaded.json()) as { file: string }
    const ranged = await fetch(`${base}/media/${CHANNEL}/${ID}/assets/${saved.file}`, {
      headers: { range: 'bytes=0-3' },
    })
    expect(ranged.status).toBe(206)
    expect(await ranged.text()).toBe('0123')
  } finally {
    await desk.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('缺失素材返回 404 JSON，符号链接不能读出内容根外的文件', async () => {
  const missing = await fetch(assetUrl('missing.mp4'))
  expect(missing.status).toBe(404)
  expect(missing.headers.get('content-type')).toContain('application/json')
  expect(await missing.json()).toMatchObject({ error: '未找到配图或视频文件' })

  const outside = path.join(root, 'outside.mp4')
  writeFileSync(outside, VIDEO_BYTES)
  symlinkSync(outside, path.join(itemDir, 'assets', 'linked.mp4'))
  const linked = await fetch(assetUrl('linked.mp4'))
  expect(linked.status).toBe(400)
  expect(await linked.json()).toMatchObject({ error: '配图和视频文件不能使用符号链接' })
  expect(lstatSync(path.join(itemDir, 'assets', 'linked.mp4')).isSymbolicLink()).toBe(true)
})
