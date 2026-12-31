#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { Client } from '@modelcontextprotocol/client'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/client'
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio'

const executable = process.argv[2]
if (!executable || !existsSync(executable)) {
  throw new Error('用法：node scripts/desktop-smoke.mjs <Electron 可执行文件>')
}

const temporary = mkdtempSync(path.join(tmpdir(), 'onebis-desktop-smoke-'))
const home = path.join(temporary, 'home')
const config = path.join(temporary, 'config')
for (const directory of [home, config]) mkdirSync(directory, { recursive: true })
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function unusedPort() {
  const server = createServer()
  const port = await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      resolve(address && typeof address === 'object' ? address.port : 0)
    })
  })
  await new Promise((resolve) => server.close(resolve))
  if (!port) throw new Error('无法分配本地测试端口')
  return port
}

const mcpPort = await unusedPort()
const cdpPort = await unusedPort()
const token = 'onebis-desktop-smoke-token'
const environment = {
  ...process.env,
  HOME: home,
  USERPROFILE: home,
  APPDATA: path.join(home, 'AppData/Roaming'),
  LOCALAPPDATA: path.join(home, 'AppData/Local'),
  XDG_CONFIG_HOME: path.join(home, '.config'),
  STUDIO_CONFIG_DIR: config,
  ONEBIS_MCP_PORT: String(mcpPort),
  ONEBIS_DESK_TOKEN: token,
  ONEBIS_MCP_TOKEN: token,
  ONEBIS_AGENT_HOME: path.join(home, '.onebis'),
}
delete environment.ELECTRON_RUN_AS_NODE
delete environment.STUDIO_CONTENT_ROOT

let isolatedExecutable = executable
if (process.platform === 'darwin' && executable.includes('.app/Contents/MacOS/')) {
  const appBundle = executable.slice(0, executable.indexOf('.app/') + 4)
  const isolatedApp = path.join(temporary, 'onebis.app')
  spawnSync('ditto', [appBundle, isolatedApp], { stdio: 'inherit' })
  isolatedExecutable = path.join(isolatedApp, 'Contents/MacOS', path.basename(executable))
} else if (process.platform !== 'linux' && path.basename(path.dirname(executable)).endsWith('-unpacked')) {
  // Linux 的 chrome-sandbox 依赖 root 所有和 setuid 位；复制到临时目录会改变这项权限。
  const isolatedApp = path.join(temporary, 'app')
  cpSync(path.dirname(executable), isolatedApp, { recursive: true })
  isolatedExecutable = path.join(isolatedApp, path.basename(executable))
}

const child = spawn(isolatedExecutable, [
  // 验收由脚本在后台完成：不弹窗、不激活应用，避免抢走正在使用电脑的人的焦点。
  '--background',
  `--remote-debugging-port=${cdpPort}`,
  `--user-data-dir=${path.join(temporary, 'chromium')}`,
  '--no-first-run',
  '--disable-default-apps',
], { env: environment, stdio: ['ignore', 'pipe', 'pipe'] })
let output = ''
child.stdout.on('data', (chunk) => { output += String(chunk) })
child.stderr.on('data', (chunk) => {
  output += String(chunk)
  if (output.length > 30_000) output = output.slice(-30_000)
})

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function waitForExit(timeoutMs) {
  if (child.exitCode !== null) return true
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.off('exit', onExit)
      resolve(false)
    }, timeoutMs)
    const onExit = () => {
      clearTimeout(timer)
      resolve(true)
    }
    child.once('exit', onExit)
  })
}

async function stopApp() {
  if (child.exitCode !== null) return
  if (process.platform === 'win32') {
    spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
  } else {
    child.kill('SIGKILL')
  }
  await waitForExit(5000)
}

let client
let stdioClient
let pageSocket
try {
  const deadline = Date.now() + 60_000
  let page
  let origin
  while (Date.now() < deadline) {
    if (child.exitCode !== null) throw new Error(`桌面应用提前退出（${child.exitCode}）\n${output}`)
    try {
      const list = await fetch(`http://127.0.0.1:${cdpPort}/json/list`).then((response) => response.ok ? response.json() : null)
      page = list?.find((entry) => entry.type === 'page' && entry.url.includes('127.0.0.1'))
      if (page) {
        origin = new URL(page.url).origin
        break
      }
    } catch {}
    await sleep(500)
  }
  if (!page || !origin) {
    let targets = null
    try { targets = await fetch(`http://127.0.0.1:${cdpPort}/json/list`).then((response) => response.json()) } catch {}
    throw new Error(`等待桌面页面超时；临时目录 ${temporary}；CDP 目标 ${JSON.stringify(targets)}\n${output}`)
  }

  const unauthorized = await fetch(`${origin}/api/settings`)
  assert(unauthorized.status === 401, `未认证设置接口应返回 401，实际为 ${unauthorized.status}`)
  const settingsResponse = await fetch(`${origin}/api/settings`, {
    headers: { authorization: `Bearer ${token}` },
  })
  assert(settingsResponse.ok, '带测试令牌的设置接口不可用')
  const settings = await settingsResponse.json()
  assert(settings.contentRoot?.path, '首次启动没有返回稿件目录')

  pageSocket = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    pageSocket.onopen = resolve
    pageSocket.onerror = reject
  })
  let commandId = 0
  const pending = new Map()
  pageSocket.onmessage = (event) => {
    const message = JSON.parse(event.data)
    if (!message.id || !pending.has(message.id)) return
    const { resolve, reject, timer } = pending.get(message.id)
    clearTimeout(timer)
    pending.delete(message.id)
    if (message.error) reject(new Error(JSON.stringify(message.error)))
    else resolve(message.result)
  }
  pageSocket.onclose = () => {
    for (const { reject, timer } of pending.values()) {
      clearTimeout(timer)
      reject(new Error('桌面页面的调试连接已关闭'))
    }
    pending.clear()
  }
  pageSocket.onerror = () => {
    for (const { reject, timer } of pending.values()) {
      clearTimeout(timer)
      reject(new Error('桌面页面的调试连接发生错误'))
    }
    pending.clear()
  }
  function cdp(method, params = {}) {
    const id = ++commandId
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id)
        reject(new Error(`CDP 请求超时：${method}`))
      }, 10_000)
      pending.set(id, { resolve, reject, timer })
      pageSocket.send(JSON.stringify({ id, method, params }))
    })
  }
  async function deskStatusFromPage() {
    const result = await cdp('Runtime.evaluate', {
      expression: 'fetch("/api/x").then((response) => response.status)',
      awaitPromise: true,
      returnByValue: true,
    })
    return result.result?.value
  }
  let pageStatus = 0
  while (Date.now() < deadline && pageStatus !== 200) {
    pageStatus = await deskStatusFromPage()
    if (pageStatus !== 200) await sleep(500)
  }
  assert(pageStatus === 200, `桌面页面未能通过启动令牌建立会话，API 状态为 ${pageStatus}`)
  // 无边框窗口由页面自己留出标题带：确认真实 Electron 壳里的 UA 标记、画布留白和窗口拖动区都生效。
  const shellExpression = `(() => {
    const desk = document.querySelector('.desk')
    const drag = document.querySelector('.desk-titlebar-drag')
    if (!desk || !drag) return null
    const box = drag.getBoundingClientRect()
    return {
      shell: document.documentElement.dataset.shell,
      padTop: getComputedStyle(desk).paddingTop,
      dragTop: Math.round(box.top),
      dragLeft: Math.round(box.left),
      dragWidth: Math.round(box.width),
      dragHeight: Math.round(box.height),
      viewportWidth: innerWidth,
      region: getComputedStyle(drag).getPropertyValue('-webkit-app-region'),
    }
  })()`
  let shellChrome = null
  while (Date.now() < deadline) {
    const result = await cdp('Runtime.evaluate', { expression: shellExpression, returnByValue: true })
    shellChrome = result.result?.value
    if (shellChrome?.shell === 'desktop' && shellChrome.dragHeight > 0) break
    await sleep(200)
  }
  assert(shellChrome?.shell === 'desktop', `桌面壳没有在 html 上标记 desktop：${JSON.stringify(shellChrome)}`)
  assert(shellChrome.padTop === '36px', `桌面标题带没有留出 36 像素：${JSON.stringify(shellChrome)}`)
  assert(
    shellChrome.dragTop === 0 && shellChrome.dragLeft === 0 && shellChrome.dragHeight === 36
      && shellChrome.dragWidth === shellChrome.viewportWidth,
    `窗口拖动区没有铺满顶部标题带：${JSON.stringify(shellChrome)}`,
  )
  assert(shellChrome.region === 'drag', `桌面标题带不是窗口拖动区：${JSON.stringify(shellChrome)}`)
  pageSocket.close()
  pageSocket = null

  let mcpState
  while (Date.now() < deadline) {
    const response = await fetch(`${origin}/api/mcp`, { headers: { authorization: `Bearer ${token}` } })
    assert(response.ok, `读取 MCP 状态失败：HTTP ${response.status}`)
    mcpState = await response.json()
    if (mcpState.state === 'ready') break
    if (mcpState.state === 'error') throw new Error(`MCP 启动失败：${JSON.stringify(mcpState)}`)
    await sleep(400)
  }
  assert(mcpState?.state === 'ready', `MCP 未就绪：${JSON.stringify(mcpState)}`)
  const stdioConfigResponse = await fetch(`${origin}/api/mcp/config?host=generic&transport=stdio`, {
    headers: { authorization: `Bearer ${token}` },
  })
  assert(stdioConfigResponse.ok, '读取 stdio MCP 配置失败')
  const stdioConfig = await stdioConfigResponse.json()
  const stdioServer = JSON.parse(stdioConfig.text).mcpServers?.onebis
  assert(stdioServer?.env?.ELECTRON_RUN_AS_NODE === '1', '桌面版 stdio MCP 配置缺少 Node 运行模式')
  assert(realpathSync(stdioServer.command) === realpathSync(isolatedExecutable), 'stdio 配置没有指向当前桌面运行时')
  stdioClient = new Client({ name: 'onebis-desktop-stdio-smoke', version: '1.0.0' })
  const stdioTransport = new StdioClientTransport({
    command: stdioServer.command,
    args: stdioServer.args,
    env: {
      ...environment,
      ...stdioServer.env,
      ONEBIS_MCP_URL: mcpState.endpoint,
      ONEBIS_MCP_TOKEN: token,
    },
    stderr: 'pipe',
  })
  await stdioClient.connect(stdioTransport)
  const stdioTools = await stdioClient.listTools()
  assert(stdioTools.tools.some((tool) => tool.name === 'save_item'), '桌面 stdio 桥接缺少 save_item')
  await stdioClient.close()
  stdioClient = null

  client = new Client({ name: 'onebis-desktop-smoke', version: '1.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(mcpState.endpoint), {
    requestInit: { headers: { authorization: `Bearer ${token}` } },
  }))
  async function callResult(name, args = {}) {
    const result = await client.callTool({ name, arguments: args })
    return result.structuredContent
  }
  async function call(name, args = {}) {
    const response = await callResult(name, args)
    assert(response?.ok, `${name} 失败：${JSON.stringify(response?.error)}`)
    return response.data
  }
  const health = await call('health')
  assert(health.channelCount === 16, `应有 16 个平台，实际为 ${health.channelCount}`)
  const created = await call('create_item', { channel: 'x', title: '桌面安装包写入验收（临时）' })
  const text = '这条稿件只写入临时目录，用来验证桌面安装包的文件锁和保存链路。'
  const saved = await call('save_item', {
    channel: 'x',
    id: created.id,
    expectedRevision: created.revision,
    patch: { body: text },
  })
  assert(saved.content?.body === text, '桌面端保存后的正文不一致')
  const stale = await callResult('save_item', {
    channel: 'x',
    id: created.id,
    expectedRevision: created.revision,
    patch: { body: '旧修订号不应覆盖当前正文' },
  })
  assert(stale.ok === false && stale.error?.code === 'conflict', '桌面端旧修订号没有返回冲突')
  const reread = await call('get_item', { channel: 'x', id: created.id })
  assert(reread.content?.body === text, '冲突后正文被覆盖')
  await client.close()
  client = null

  const version = await fetch(`http://127.0.0.1:${cdpPort}/json/version`).then((response) => response.json())
  const browserSocket = new WebSocket(version.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    browserSocket.onopen = resolve
    browserSocket.onerror = reject
  })
  browserSocket.send(JSON.stringify({ id: 1, method: 'Browser.close' }))
  browserSocket.close()
  assert(await waitForExit(20_000), `关闭窗口后桌面进程没有退出\n${output.slice(-8000)}`)

  console.log(JSON.stringify({
    ok: true,
    contentRoot: settings.contentRoot.path,
    pageAuthenticated: true,
    mcpTools: 'listed through connected client',
    channelCount: health.channelCount,
    saved: true,
    revisionConflict: true,
    closed: true,
  }, null, 2))
} catch (error) {
  const mcpLog = path.join(config, 'logs', 'mcp.log')
  const mcpOutput = existsSync(mcpLog) ? `\nMCP 日志：\n${readFileSync(mcpLog, 'utf8').slice(-8000)}` : ''
  throw new Error(`${error instanceof Error ? error.stack : String(error)}\n${output.slice(-12_000)}${mcpOutput}`)
} finally {
  if (pageSocket) pageSocket.close()
  if (client) await client.close().catch(() => {})
  if (stdioClient) await stdioClient.close().catch(() => {})
  await stopApp()
  rmSync(temporary, { recursive: true, force: true })
}
