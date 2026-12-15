#!/usr/bin/env node
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const args = process.argv.slice(2)

function valueOf(flag) {
  const index = args.indexOf(flag)
  if (index < 0) return undefined
  const value = args[index + 1]
  if (!value) {
    process.stderr.write(`${flag} 缺少参数\n`)
    process.exit(1)
  }
  return value
}

if (args.includes('--help') || args.includes('-h')) {
  process.stdout.write(`用法：onebis [--port 8800] [--content-root <目录>] [--no-open]\n\n默认打开浏览器：页面使用随机可用端口，MCP 使用 8790。\n没有已保存目录时，示例内容会复制到空的 ~/Onebis。\n`)
  process.exit(0)
}

const rootFlag = valueOf('--content-root')
if (rootFlag) process.env.STUDIO_CONTENT_ROOT = rootFlag
const port = Number(valueOf('--port') ?? 0)
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  process.stderr.write('--port 必须是 0～65535 之间的整数\n')
  process.exit(1)
}
const requestedMcpPort = process.env.ONEBIS_MCP_PORT === undefined ? null : Number(process.env.ONEBIS_MCP_PORT)
if (requestedMcpPort !== null && (!Number.isInteger(requestedMcpPort) || requestedMcpPort < 1 || requestedMcpPort > 65535)) {
  process.stderr.write('ONEBIS_MCP_PORT 必须是 1～65535 之间的整数\n')
  process.exit(1)
}

const [config, { apiText }] = await Promise.all([
  import(pathToFileURL(path.join(root, 'dist/config.js')).href),
  import(pathToFileURL(path.join(root, 'dist/locale/apiCopy.js')).href),
])
config.initializeUserContentRoot()

const selectedRoot = process.env.STUDIO_CONTENT_ROOT?.trim() || config.readSettings().contentRoot
if (selectedRoot) {
  const checked = config.checkContentRoot(selectedRoot)
  if (!checked.ok) {
    process.stderr.write(`${apiText('zh', checked.error)}\n`)
    process.exit(1)
  }
  process.env.STUDIO_CONTENT_ROOT = checked.path
}

const [{ listenProductionDesk }, { startMcpCompanion, stopMcpCompanion }, { deskLaunchUrl }, { openBrowser }] = await Promise.all([
  import(pathToFileURL(path.join(root, 'dist/server/productionDesk.js')).href),
  import(pathToFileURL(path.join(root, 'dist/server/mcpCompanion.js')).href),
  import(pathToFileURL(path.join(root, 'dist/server/deskAuth.js')).href),
  import(pathToFileURL(path.join(root, 'dist/core/openBrowser.js')).href),
])

let desk
let stopping = false

async function stop(code = 0) {
  if (stopping) return
  stopping = true
  await stopMcpCompanion()
  if (desk) await desk.close()
  process.exit(code)
}

process.on('SIGINT', () => void stop())
process.on('SIGTERM', () => void stop())

const parentPid = Number(valueOf('--parent-pid') ?? 0)
if (parentPid > 0) {
  const timer = setInterval(() => {
    try {
      process.kill(parentPid, 0)
    } catch {
      void stop()
    }
  }, 1000)
  timer.unref()
}

try {
  process.env.ONEBIS_MCP_PORT = String(requestedMcpPort ?? 8790)
  await startMcpCompanion()
  desk = await listenProductionDesk(port)
  const url = deskLaunchUrl(desk.port)
  console.log(`Onebis 已在本机打开：${url}`)
  console.log(`MCP：http://127.0.0.1:${process.env.ONEBIS_MCP_PORT}/mcp`)
  if (!args.includes('--no-open')) openBrowser(url)
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  await stop(1)
}
