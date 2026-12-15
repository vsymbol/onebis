import { createServer as createNetServer } from 'node:net'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { createServer } from 'vite'
import { openBrowser } from '../core/openBrowser.ts'
import { startContentWatch, stopContentWatch } from '../core/watch.ts'
import { DESK_HOST, DESK_PORT } from '../http.ts'
import { startMcpCompanion, stopMcpCompanion } from './mcpCompanion.ts'
import { deskLaunchUrl } from './deskAuth.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
export const STUDIO_HOST = DESK_HOST
export const STUDIO_PORT = DESK_PORT

function unusedPort(host: string): Promise<number> {
  const server = createNetServer()
  return new Promise((resolve, reject) => {
    server.listen(0, host, () => {
      const addr = server.address()
      const port = typeof addr === 'object' && addr ? addr.port : 0
      server.close((error) => (error ? reject(error) : resolve(port)))
    })
    server.on('error', reject)
  })
}

export async function listenDesk(port = STUDIO_PORT) {
  const boundPort = port === 0 ? await unusedPort(STUDIO_HOST) : port
  const forTest = port === 0
  const server = await createServer({
    configFile: path.join(here, '../../web/vite.config.ts'),
    clearScreen: false,
    // 测试只打 API 和壳层 HTML。Vite 合并配置时会把 include 数组接在一起，
    // 返回空数组清不掉 vite.config 里的依赖，所以这里直接改掉已合并的列表。
    ...(forTest
      ? {
          plugins: [
            {
              name: 'desk-test-skip-optimize',
              enforce: 'post',
              config(config) {
                config.optimizeDeps ??= {}
                config.optimizeDeps.include = []
                config.optimizeDeps.entries = []
                config.optimizeDeps.noDiscovery = true
                // 测试没有页面来结束依赖爬取。开着这项，listen 会一直等。
                config.optimizeDeps.holdUntilCrawlEnd = false
              },
            },
          ],
        }
      : {}),
    server: {
      host: STUDIO_HOST,
      port: boundPort,
      strictPort: true,
      ...(forTest ? { watch: null, preTransformRequests: false } : {}),
    },
  })
  // 内容监听有自己的测试。测试端口再开一套，超时后下一条会把同一把监听关掉。
  if (!forTest) startContentWatch()
  await server.listen()
  const addr = server.httpServer?.address()
  const bound = typeof addr === 'object' && addr ? addr.port : boundPort
  return {
    port: bound,
    close: () => {
      if (!forTest) stopContentWatch()
      return server.close()
    },
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const argv = process.argv.slice(2)
  const port = Number(argv.find((arg) => /^\d+$/.test(arg)) ?? STUDIO_PORT)
  const { port: bound, close } = await listenDesk(port)
  void startMcpCompanion().catch((error) => console.error(error instanceof Error ? error.message : String(error)))
  const shutdown = () => {
    void stopMcpCompanion().finally(() => {
      void close().finally(() => process.exit(0))
    })
  }
  process.on('SIGINT', shutdown)
  process.on('SIGTERM', shutdown)
  const url = deskLaunchUrl(bound)
  console.log(`Onebis 已在本机打开：${url}`)
  console.log('只监听本机。模型按当前连接生成，本机模型默认不常驻。MCP 随本进程启动，退出时一并关闭。')
  // 端口 0 是测试入口；--no-open 留给自动化自行加载页面。
  if (port !== 0 && !argv.includes('--no-open')) openBrowser(url)
}
