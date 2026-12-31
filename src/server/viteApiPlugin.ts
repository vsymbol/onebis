import { createReadStream, existsSync, lstatSync, readFileSync, realpathSync, statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import path from 'node:path'
import type { Plugin } from 'vite'
import { openEventStream } from './eventStream.ts'
import { handleDeskApi, handleDeskCreate } from './api.ts'
import { handleMcpApi } from './mcpCompanion.ts'
import { handleAiDraftApi } from './aiDraftApi.ts'
import { assetMime, handleMediaRequest } from './media.ts'
import { generateLlmSse, generateMessagesOrThrow, handleLlmApi } from '../llm/api.ts'
import { studioLlm } from '../llm/runtime.ts'
import { DESK_SESSION_PATH, requestPath } from '../http.ts'
import { apiText, presentError } from '../locale/apiCopy.ts'
import { localeFromAcceptLanguage, type StudioLocale } from '../locale.ts'
import { isImageLine } from '../core/kindBase.ts'
import { BLOCK_LINES, LINE_OUTLETS } from '../core/ship.ts'
import { CONTENT_ROOT } from '../paths.ts'
import { isSafeAssetFileName } from '../core/assetNames.ts'
import { resolveExistingMediaAsset } from '../core/mediaAssets.ts'
import { isDeskAuthorized, setDeskSessionCookie } from './deskAuth.ts'

function requestLocale(req: IncomingMessage): StudioLocale {
  const raw = req.headers['accept-language']
  return localeFromAcceptLanguage(Array.isArray(raw) ? raw.join(',') : raw)
}

const MAX_JSON_BODY_BYTES = 8 * 1024 * 1024

class BodyTooLargeError extends Error {}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'] ?? 0)
    if (Number.isFinite(declared) && declared > MAX_JSON_BODY_BYTES) {
      reject(new BodyTooLargeError())
      req.resume()
      return
    }
    const chunks: Buffer[] = []
    let size = 0
    let settled = false
    const fail = (error: Error) => {
      if (settled) return
      settled = true
      req.removeListener('data', onData)
      req.resume()
      reject(error)
    }
    const onData = (chunk: Buffer) => {
      if (settled) return
      size += chunk.length
      if (size > MAX_JSON_BODY_BYTES) {
        fail(new BodyTooLargeError())
        return
      }
      chunks.push(chunk)
    }
    req.on('data', onData)
    req.once('end', () => {
      if (settled) return
      settled = true
      resolve(Buffer.concat(chunks).toString('utf8'))
    })
    req.once('error', (error) => fail(error))
  })
}

function notFound(res: ServerResponse): void {
  res.statusCode = 404
  res.setHeader('cache-control', 'no-store')
  res.end()
}

function pipeFile(res: ServerResponse, abs: string, start?: number, end?: number): void {
  const stream = createReadStream(abs, start == null ? undefined : { start, end })
  const stop = () => {
    stream.destroy()
  }
  stream.on('error', stop)
  res.on('error', stop)
  res.on('close', stop)
  stream.pipe(res)
}

function sendFile(res: ServerResponse, abs: string, type: string): void {
  let info: ReturnType<typeof lstatSync>
  try {
    info = lstatSync(abs)
  } catch {
    notFound(res)
    return
  }
  if (!info.isFile() || info.isSymbolicLink()) {
    notFound(res)
    return
  }
  res.statusCode = 200
  res.setHeader('content-type', type)
  res.setHeader('cache-control', 'no-store')
  res.end(readFileSync(abs))
}

/** 视频要能拖动进度，Safari 也只播放支持 Range 的视频，所以标杆文件按字节区间返回。 */
export function sendRanged(req: IncomingMessage, res: ServerResponse, abs: string, type: string): void {
  if (!existsSync(abs)) {
    notFound(res)
    return
  }
  const info = statSync(abs)
  if (!info.isFile()) {
    notFound(res)
    return
  }
  const size = info.size
  res.setHeader('content-type', type)
  res.setHeader('cache-control', 'no-store')
  res.setHeader('accept-ranges', 'bytes')
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? '')
  if (!m || (m[1] === '' && m[2] === '')) {
    res.statusCode = 200
    res.setHeader('content-length', size)
    pipeFile(res, abs)
    return
  }
  const start = m[1] === '' ? Math.max(size - Number(m[2]), 0) : Number(m[1])
  const end = m[1] === '' || m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1)
  if (start > end || start >= size) {
    res.statusCode = 416
    res.setHeader('content-range', `bytes */${size}`)
    res.end()
    return
  }
  res.statusCode = 206
  res.setHeader('content-range', `bytes ${start}-${end}/${size}`)
  res.setHeader('content-length', end - start + 1)
  pipeFile(res, abs, start, end)
}

function isStudioPageOrigin(origin: string | undefined, host: string | undefined): boolean {
  if (!origin || !host) return false
  try {
    const page = new URL(origin)
    const current = new URL(`http://${host}`)
    const loopback = (hostname: string) => hostname === '127.0.0.1' || hostname === 'localhost'
    return page.protocol === 'http:' && page.port === current.port && loopback(page.hostname) && loopback(current.hostname)
  } catch {
    return false
  }
}

function isStudioMutatingMethod(method: string): boolean {
  return method === 'PATCH' || method === 'POST' || method === 'PUT' || method === 'DELETE'
}

function pathIsInside(root: string, target: string): boolean {
  const relative = path.relative(root, target)
  return relative === '' || (relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative))
}

/** Vite 的 /@fs 与 /@id 都能读取绝对路径；稿件只允许走带鉴权的 Desk 路由。 */
function isDirectContentFileRequest(pathname: string): boolean {
  const prefix = pathname.startsWith('/@fs/') ? '/@fs/' : pathname.startsWith('/@id/') ? '/@id/' : null
  if (!prefix) return false
  let requested: string
  try {
    requested = decodeURIComponent(pathname.slice(prefix.length))
  } catch {
    return false
  }
  const absolute = path.resolve(path.parse(CONTENT_ROOT).root, requested)
  let canonical = absolute
  try {
    canonical = realpathSync(absolute)
  } catch {
    // 文件不存在时无法解析符号链接，继续使用规范化后的绝对路径。
  }
  return pathIsInside(realpathSync(CONTENT_ROOT), canonical)
}

function rejectForbiddenOrigin(res: ServerResponse): void {
  res.statusCode = 403
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify({ error: 'Forbidden origin' }))
}

function rejectUnauthorized(res: ServerResponse): void {
  res.statusCode = 401
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.setHeader('www-authenticate', 'Bearer realm="onebis-desk"')
  res.end(JSON.stringify({ error: '需要有效的 Desk 访问令牌', code: 'desk_unauthorized' }))
}

function handleBodyReadError(
  error: unknown,
  res: ServerResponse,
  locale: StudioLocale,
  next: (error?: unknown) => void,
): void {
  if (!(error instanceof BodyTooLargeError)) {
    next(error)
    return
  }
  if (res.headersSent || res.writableEnded || res.destroyed) return
  res.statusCode = 413
  res.setHeader('content-type', 'application/json; charset=utf-8')
  res.setHeader('cache-control', 'no-store')
  res.end(JSON.stringify({ error: apiText(locale, 'bodyTooLarge') }))
}

function safeContentFile(directories: string[], name: string): string | null {
  let current = CONTENT_ROOT
  for (const segment of directories) {
    current = path.join(current, segment)
    try {
      const info = lstatSync(current)
      if (info.isSymbolicLink() || !info.isDirectory()) return null
    } catch {
      return null
    }
  }
  const file = path.join(current, name)
  try {
    const info = lstatSync(file)
    if (!info.isFile() || info.isSymbolicLink()) return null
  } catch {
    return null
  }
  return file
}

export function platformAssetPath(line: string, name: string): string | null {
  if (!(line in LINE_OUTLETS) || !isSafeAssetFileName(name)) return null
  return safeContentFile(['platforms', line, 'assets'], name)
}

export function articleImagePath(articleId: string, name: string): string | null {
  if (!/^[\w.-]+$/.test(articleId) || !/^[\w.-]+\.(svg|png|jpe?g)$/.test(name)) return null
  for (const line of ['wechat', ...BLOCK_LINES] as const) {
    const asset = resolveExistingMediaAsset(line, articleId, name)
    if (asset) return asset.abs
  }
  return null
}

type MiddlewareNext = (error?: unknown) => void

function isStudioHost(host: string | undefined): boolean {
  if (!host) return false
  try {
    const url = new URL(`http://${host}`)
    return (url.hostname === '127.0.0.1' || url.hostname === 'localhost') && !url.username && !url.password
  } catch {
    return false
  }
}

/** 开发服务器与生产本地服务共用同一套 API、媒体和来源校验。 */
export function studioMiddleware(req: IncomingMessage, res: ServerResponse, next: MiddlewareNext): void {
        const u = new URL(req.url ?? '/', 'http://127.0.0.1')
        const p = requestPath(u)
        const method = req.method ?? 'GET'
        if (isDirectContentFileRequest(p)) {
          notFound(res)
          return
        }
        const localDataRoute = p === '/api' || p.startsWith('/api/') || p.startsWith('/media/') ||
          p.startsWith('/platform-assets/') || p.startsWith('/wechat-article-images/') ||
          p.startsWith('/note-images/') || p.startsWith('/douyin-film-stills/')
        if ((localDataRoute || p === DESK_SESSION_PATH) && !isStudioHost(req.headers.host)) {
          res.statusCode = 403
          res.setHeader('content-type', 'application/json; charset=utf-8')
          res.setHeader('cache-control', 'no-store')
          res.end(JSON.stringify({ error: 'Forbidden host' }))
          return
        }

        if (p === DESK_SESSION_PATH) {
          if (method !== 'POST' && method !== 'GET') {
            res.statusCode = 405
            res.end()
            return
          }
          if (!isDeskAuthorized(req)) {
            rejectUnauthorized(res)
            return
          }
          setDeskSessionCookie(res)
          res.statusCode = 200
          res.setHeader('content-type', 'application/json; charset=utf-8')
          res.setHeader('cache-control', 'no-store')
          res.end('{"ok":true}')
          return
        }

        if (localDataRoute && !isDeskAuthorized(req)) {
          rejectUnauthorized(res)
          return
        }

        const asset = p.match(/^\/platform-assets\/([^/]+)\/([^/]+)$/)
        if (asset && asset[1] && asset[2]) {
          let abs: string | null = null
          try {
            abs = platformAssetPath(decodeURIComponent(asset[1]), decodeURIComponent(asset[2]))
          } catch {
            notFound(res)
            return
          }
          if (!abs) {
            notFound(res)
            return
          }
          sendFile(res, abs, assetMime(abs))
          return
        }

        const articleImage = p.match(/^\/wechat-article-images\/([^/]+)\/([^/]+)$/)
        if (articleImage) {
          const articleId = decodeURIComponent(articleImage[1] ?? '')
          const name = decodeURIComponent(articleImage[2] ?? '')
          const abs = articleImagePath(articleId, name)
          if (!abs) {
            notFound(res)
            return
          }
          const type = name.endsWith('.svg')
            ? 'image/svg+xml; charset=utf-8'
            : name.endsWith('.jpg') || name.endsWith('.jpeg')
              ? 'image/jpeg'
              : 'image/png'
          sendFile(res, abs, type)
          return
        }

        const noteImage = p.match(/^\/note-images\/([^/]+)\/([^/]+)\/([^/]+)$/)
        if (noteImage) {
          const line = decodeURIComponent(noteImage[1] ?? '')
          const noteId = decodeURIComponent(noteImage[2] ?? '')
          const name = decodeURIComponent(noteImage[3] ?? '')
          const abs = isImageLine(line) && /^[\w.-]+\.png$/.test(name)
            ? resolveExistingMediaAsset(line, noteId, name)?.abs ?? null
            : null
          if (!abs) {
            notFound(res)
            return
          }
          sendFile(res, abs, 'image/png')
          return
        }

        const still = p.match(/^\/douyin-film-stills\/([^/]+)$/)
        if (still) {
          const name = decodeURIComponent(still[1] ?? '')
          const abs = /^[\w.-]+\.png$/.test(name)
            ? safeContentFile(['platforms', 'douyin', 'assets', 'film-stills'], name)
            : null
          if (!abs) {
            notFound(res)
            return
          }
          sendFile(res, abs, 'image/png')
          return
        }

        const locale = requestLocale(req)

        // 原始视频字节不能进入下面的 JSON 文本缓冲。读取路由也由同一个处理器返回 Range。
        if (p.startsWith('/media/') || p.startsWith('/api/media/')) {
          if (isStudioMutatingMethod(method) && !isStudioPageOrigin(req.headers.origin, req.headers.host)) {
            req.resume()
            rejectForbiddenOrigin(res)
            return
          }
          if (handleMediaRequest(req, res)) return
        }

        if (isStudioMutatingMethod(method) && !isStudioPageOrigin(req.headers.origin, req.headers.host)) {
          if (method === 'PATCH' || method === 'POST' || method === 'PUT') {
            void readBody(req)
              .then(() => rejectForbiddenOrigin(res))
              .catch((error: unknown) => handleBodyReadError(error, res, locale, next))
            return
          }
          rejectForbiddenOrigin(res)
          return
        }
        if (p === '/api/events' && method === 'GET') {
          openEventStream(req, res)
          return
        }
        if (p === '/api/llm' || p.startsWith('/api/llm/')) {
          const finishLlm = async (body: string) => {
            if (p === '/api/llm/generate' && method === 'POST') {
              try {
                generateMessagesOrThrow(body)
              } catch (err) {
                res.statusCode = 400
                res.setHeader('content-type', 'application/json; charset=utf-8')
                res.setHeader('cache-control', 'no-store')
                res.end(JSON.stringify({ error: err instanceof Error ? presentError(err.message, locale) : apiText(locale, 'patchFormat') }))
                return
              }
              res.statusCode = 200
              res.setHeader('content-type', 'text/event-stream; charset=utf-8')
              res.setHeader('cache-control', 'no-store')
              const ac = new AbortController()
              let settled = false
              const onClose = () => {
                if (!settled) ac.abort()
              }
              req.once('close', onClose)
              res.on('error', onClose)
              try {
                await generateLlmSse(
                  body,
                  studioLlm(),
                  (chunk) => {
                    if (res.writableEnded || res.destroyed) return
                    try {
                      res.write(chunk)
                    } catch {
                      onClose()
                    }
                  },
                  ac.signal,
                )
                settled = true
                res.end()
              } catch (err) {
                settled = true
                const message = err instanceof Error && err.message ? presentError(err.message, locale) : apiText(locale, 'generateFailed')
                if (res.headersSent) {
                  if (!ac.signal.aborted) res.write(`data: ${JSON.stringify({ error: message })}\n\n`)
                  res.end()
                  return
                }
                res.statusCode = 409
                res.setHeader('content-type', 'application/json; charset=utf-8')
                res.end(JSON.stringify({ error: message }))
              } finally {
                req.off('close', onClose)
              }
              return
            }
            const api = await handleLlmApi(u, { method, body, locale })
            if (!api) {
              next()
              return
            }
            res.statusCode = api.status
            res.setHeader('content-type', api.type)
            res.setHeader('cache-control', 'no-store')
            res.end(api.body)
          }
          if (method === 'PATCH' || method === 'POST' || method === 'PUT') {
            void readBody(req).then(finishLlm).catch((error: unknown) => handleBodyReadError(error, res, locale, next))
            return
          }
          void finishLlm('').catch(next)
          return
        }
        if (p === '/api/mcp' || p.startsWith('/api/mcp/')) {
          const runMcp = () => {
            void handleMcpApi(p, method, u)
              .then((api) => {
                if (!api) {
                  next()
                  return
                }
                res.statusCode = api.status
                res.setHeader('content-type', api.type)
                res.setHeader('cache-control', 'no-store')
                res.end(api.body)
              })
              .catch(next)
          }
          if (method === 'POST') {
            void readBody(req).then(() => runMcp()).catch((error: unknown) => handleBodyReadError(error, res, locale, next))
            return
          }
          runMcp()
          return
        }
        if (p === '/api/ai-draft' || p.startsWith('/api/ai-draft/')) {
          const runAiDraft = (body: string) => {
            const api = handleAiDraftApi(p, method, body)
            if (!api) {
              next()
              return
            }
            res.statusCode = api.status
            res.setHeader('content-type', api.type)
            res.setHeader('cache-control', 'no-store')
            res.end(api.body)
          }
          if (isStudioMutatingMethod(method)) {
            void readBody(req).then(runAiDraft).catch((error: unknown) => handleBodyReadError(error, res, locale, next))
            return
          }
          runAiDraft('')
          return
        }
        const finish = async (body: string) => {
          try {
            const created = await handleDeskCreate(u, { method, body, locale })
            const api = created ?? await handleDeskApi(u, { method, body, locale })
            if (!api) {
              next()
              return
            }
            res.statusCode = api.status
            res.setHeader('content-type', api.type)
            res.setHeader('cache-control', 'no-store')
            res.end(api.body)
          } catch (err) {
            console.error(err)
            if (res.writableEnded) return
            res.statusCode = 500
            res.setHeader('content-type', 'application/json; charset=utf-8')
            res.setHeader('cache-control', 'no-store')
            const message = err instanceof Error && err.message ? err.message : 'Internal Server Error'
            res.end(JSON.stringify({ error: message }))
          }
        }
        if (method === 'PATCH' || method === 'POST' || method === 'PUT') {
          void readBody(req).then(finish).catch((error: unknown) => handleBodyReadError(error, res, locale, next))
          return
        }
        void finish('').catch(next)
}

export function studioApi(): Plugin {
  return {
    name: 'studio-api',
    configureServer(server) {
      server.middlewares.use(studioMiddleware)
    },
  }
}
