import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createReadStream, existsSync, statSync } from 'node:fs'
import path from 'node:path'
import { PACKAGE_ROOT } from '../config.ts'
import { DESK_HOST } from '../http.ts'
import { startContentWatch, stopContentWatch } from '../core/watch.ts'
import { studioMiddleware } from './viteApiPlugin.ts'
import { closeAllEventStreams } from './eventStream.ts'

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.woff2': 'font/woff2',
}

function webRoot(): string {
  const root = path.join(PACKAGE_ROOT, 'dist/web')
  if (!existsSync(path.join(root, 'index.html'))) {
    throw new Error('缺少 dist/web/index.html，请先运行 npm run web:build')
  }
  return root
}

function serveWeb(req: IncomingMessage, res: ServerResponse, root: string): void {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.statusCode = 405
    res.end()
    return
  }
  let pathname: string
  try {
    pathname = decodeURIComponent(new URL(req.url ?? '/', 'http://127.0.0.1').pathname)
  } catch {
    res.statusCode = 400
    res.end()
    return
  }
  const requested = path.resolve(root, `.${pathname}`)
  const inside = requested === root || requested.startsWith(root + path.sep)
  const actual = inside && existsSync(requested) && statSync(requested).isFile() ? requested : null
  if (!actual && pathname.startsWith('/assets/')) {
    res.statusCode = 404
    res.setHeader('cache-control', 'no-store')
    res.end()
    return
  }
  const file = actual ?? path.join(root, 'index.html')
  const extension = path.extname(file).toLowerCase()
  res.statusCode = 200
  res.setHeader('content-type', MIME[extension] ?? 'application/octet-stream')
  const hashedAsset = pathname.startsWith('/assets/') && (extension === '.js' || extension === '.css')
  const cacheControl = hashedAsset
    ? 'public, max-age=31536000, immutable'
    : extension === '.html'
      ? 'no-store'
      : 'no-cache'
  res.setHeader('cache-control', cacheControl)
  if (req.method === 'HEAD') {
    res.end()
    return
  }
  createReadStream(file).pipe(res)
}

export async function listenProductionDesk(port = 0): Promise<{ port: number; close: () => Promise<void> }> {
  const root = webRoot()
  startContentWatch()
  const server = createServer((req, res) => {
    studioMiddleware(req, res, (error) => {
      if (error) {
        res.statusCode = 500
        res.end()
        return
      }
      serveWeb(req, res, root)
    })
  })
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject)
    server.listen(port, DESK_HOST, resolve)
  })
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('本地页面服务没有返回有效端口')
  return {
    port: address.port,
    close: async () => {
      stopContentWatch()
      closeAllEventStreams()
      await new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve())))
    },
  }
}
