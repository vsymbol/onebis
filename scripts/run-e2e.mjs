#!/usr/bin/env node
/**
 * Playwright e2e 入口的 node 包装：替代 POSIX 专用的 `env -u PLAYWRIGHT_BROWSERS_PATH`，
 * 让 Windows 也能跑同一命令。用法：node scripts/run-e2e.mjs [playwright 参数]
 */
import { spawnSync } from 'node:child_process'
import { createServer } from 'node:net'

async function unusedPort() {
  const server = createServer()
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve))
  const address = server.address()
  if (!address || typeof address === 'string') throw new Error('无法分配测试端口')
  const { port } = address
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  return port
}

function validPort(value) {
  if (value === undefined) return false
  const port = Number(value)
  return Number.isInteger(port) && port >= 1 && port <= 65535
}

const env = { ...process.env }
delete env.PLAYWRIGHT_BROWSERS_PATH
// 示例日期、截图和预览按中国时区生成；CI 默认 UTC 会把同一份稿件显示成前一天。
env.TZ = 'Asia/Shanghai'
if (!validPort(env.ONEBIS_E2E_PORT)) env.ONEBIS_E2E_PORT = String(await unusedPort())
if (!validPort(env.ONEBIS_MCP_PORT) || Number(env.ONEBIS_MCP_PORT) === Number(env.ONEBIS_E2E_PORT)) {
  do env.ONEBIS_MCP_PORT = String(await unusedPort())
  while (Number(env.ONEBIS_MCP_PORT) === Number(env.ONEBIS_E2E_PORT))
}

if (process.argv.includes('--headed')) env.ONEBIS_E2E_HEADED = '1'
const { status } = spawnSync('npx', ['playwright', 'test', ...process.argv.slice(2)], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
  env,
})
process.exit(status ?? 1)
