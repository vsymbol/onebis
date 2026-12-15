#!/usr/bin/env node
/**
 * 常驻 HTTP 的启动器。先读 --content-root，再加载构建产物。
 */
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const rootFlag = process.argv.indexOf('--content-root')
if (rootFlag >= 0) {
  const value = process.argv[rootFlag + 1]
  if (!value) {
    process.stderr.write('--content-root 缺少参数\n')
    process.exit(1)
  }
  process.env.STUDIO_CONTENT_ROOT = value
}

const packageRoot = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const dist = path.join(packageRoot, 'dist', 'mcp.js')
if (!existsSync(dist)) {
  const advice = existsSync(path.join(packageRoot, 'src', 'mcp.ts'))
    ? '请先运行 npm run mcp:build'
    : '请重新安装完整的 onebis 包'
  process.stderr.write(`尚未生成构建产物，${advice}\n`)
  process.exit(1)
}
const [config, { apiText }] = await Promise.all([
  import(pathToFileURL(path.join(packageRoot, 'dist', 'config.js')).href),
  import(pathToFileURL(path.join(packageRoot, 'dist/locale/apiCopy.js')).href),
])
const selectedRoot = process.env.STUDIO_CONTENT_ROOT?.trim() || config.readSettings().contentRoot
if (!selectedRoot) {
  process.stderr.write('尚未指定稿件目录。请用 --content-root <已有目录> 或 STUDIO_CONTENT_ROOT 指定正式目录；也可以先在 Onebis 设置中保存稿件目录。只有明确用于演示时才指定随包 examples 目录。\n')
  process.exit(1)
}
const checked = config.checkContentRoot(selectedRoot)
if (!checked.ok) {
  process.stderr.write(`${apiText('zh', checked.error)}\n`)
  process.exit(1)
}
process.env.STUDIO_CONTENT_ROOT = checked.path

const server = await import(pathToFileURL(dist).href)
let started
try {
  started = await server.startMcpHttp()
} catch (error) {
  process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`)
  process.exit(1)
}
process.stderr.write(`Onebis MCP 服务正在监听 http://127.0.0.1:${started.port}\n`)
const stop = () => {
  void started.close().finally(() => process.exit(0))
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
