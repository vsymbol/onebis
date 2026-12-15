#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  writeFileSync,
} from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { checkReleaseVersion } from './check-release-version.mjs'

const root = path.resolve(import.meta.dirname, '..')
const temporary = mkdtempSync(path.join(tmpdir(), 'onebis-package-check-'))
const prefix = path.join(temporary, 'consumer')
const contentRoot = path.join(temporary, 'content')
const configRoot = path.join(temporary, 'config')
const homeRoot = path.join(temporary, 'home')
const tarDir = path.join(temporary, 'tarball')
for (const dir of [prefix, contentRoot, configRoot, homeRoot, tarDir]) mkdirSync(dir, { recursive: true })

const environment = {
  ...process.env,
  HOME: homeRoot,
  ONEBIS_DESK_TOKEN: 'onebis-package-check-token',
  ONEBIS_MCP_TOKEN: 'onebis-package-check-mcp-token',
  STUDIO_CONTENT_ROOT: contentRoot,
  STUDIO_CONFIG_DIR: configRoot,
  ONEBIS_AGENT_HOME: path.join(homeRoot, '.onebis'),
  ONEBIS_SKILLS_STATE_FILE: path.join(contentRoot, '.skills-state.json'),
  ONEBIS_MCP_PORT: '0',
  npm_config_registry: 'https://registry.npmjs.org/',
}
for (const key of Object.keys(environment)) {
  if (/^(?:NODE_AUTH_TOKEN|NPM_TOKEN|npm_.*token)$/i.test(key)) delete environment[key]
}

function run(command, args, options = {}) {
  const executable = command === 'npm' && process.platform === 'win32' ? 'npm.cmd' : command
  const result = spawnSync(executable, args, {
    cwd: options.cwd ?? root,
    env: options.env ?? environment,
    encoding: 'utf8',
    timeout: options.timeout ?? 180_000,
    shell: process.platform === 'win32',
  })
  if (result.status !== 0) {
    throw new Error(`${command} ${args.join(' ')} 失败（${result.status}）\n${result.stdout}\n${result.stderr}`)
  }
  return result.stdout
}

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

async function unusedPort() {
  const probe = createServer()
  const port = await new Promise((resolve, reject) => {
    probe.once('error', reject)
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address()
      resolve(typeof address === 'object' && address ? address.port : 0)
    })
  })
  await new Promise((resolve) => probe.close(resolve))
  assert(port > 0, '无法分配测试用 MCP 端口')
  return port
}

async function terminate(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return
  const exited = new Promise((resolve) => child.once('exit', resolve))
  child.kill('SIGTERM')
  const force = setTimeout(() => child.kill('SIGKILL'), 5000)
  await exited
  clearTimeout(force)
}

const deskHeaders = { authorization: `Bearer ${environment.ONEBIS_DESK_TOKEN}` }
const mcpHeaders = { authorization: `Bearer ${environment.ONEBIS_MCP_TOKEN}` }

async function waitForMcpState(origin, expected) {
  let state = null
  for (let attempt = 0; attempt < 80; attempt += 1) {
    const response = await fetch(`${origin}/api/mcp`, { headers: deskHeaders })
    assert(response.ok, `读取 MCP 状态失败：HTTP ${response.status}`)
    state = await response.json()
    if (state.state === expected) return state
    if (state.state === 'error') throw new Error(`MCP 进入错误状态：${state.error}`)
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error(`等待 MCP 状态 ${expected} 超时，最后状态为 ${JSON.stringify(state)}`)
}

let server
let studio
try {
  run('npm', ['ci', '--dry-run', '--ignore-scripts', '--no-audit', '--no-fund', '--workspaces=false'])
  mkdirSync(path.join(root, 'dist'), { recursive: true })
  writeFileSync(path.join(root, 'dist/stale-release-probe.js'), 'export const stale = true\n')
  run('npm', ['run', 'build'])
  assert(!existsSync(path.join(root, 'dist/stale-release-probe.js')), '构建没有清除 dist 中的旧模块')
  assert(existsSync(path.join(root, 'dist/llm/writer.md')), '构建后缺少 dist/llm/writer.md')
  assert(
    readFileSync(path.join(root, 'src/llm/writer.md'), 'utf8') ===
      readFileSync(path.join(root, 'dist/llm/writer.md'), 'utf8'),
    'writer.md 编译前后内容不一致',
  )

  const packOutput = run('npm', ['pack', '--ignore-scripts', '--json', '--pack-destination', tarDir])
  const packed = JSON.parse(packOutput)[0]
  const actualTarball = packed.filename
  assert(actualTarball, 'npm pack 没有生成 tarball')
  const packageFile = path.join(tarDir, actualTarball)
  assert(existsSync(packageFile), `tarball 不存在：${packageFile}`)

  const entries = new Set(packed.files.map((file) => `package/${file.path}`))
  const required = [
    'package/package.json',
    'package/dist/mcp.js',
    'package/dist/llm/writer.md',
    'package/dist/web/index.html',
    'package/bin/onebis-studio.mjs',
    'package/bin/onebis-mcp-server.mjs',
    'package/bin/onebis-mcp-stdio.mjs',
    'package/plugin.json',
    'package/mcp.json',
    'package/CODE_OF_CONDUCT.md',
    'package/THIRD_PARTY_NOTICES.md',
    'package/examples/LICENSE',
    'package/docs/本机模型.md',
    'package/local-llm/model.json',
    'package/local-llm/paths.mjs',
  ]
  for (const file of required) assert(entries.has(file), `发布包缺少 ${file}`)
  const forbidden = [...entries].filter((file) =>
    /(?:^|\/)(?:tests?|node_modules|\.venv|weights|runtime|runtime-fake|test-results|\.tmp|\.onebis)(?:\/|$)/.test(file) ||
    /(?:^|\/)\.env(?:\.|$)/.test(file) ||
    /\/local-llm\/(?:ensure|serve|generate)\.(?:mjs|py)$/.test(file) ||
    /\.(?:pem|p8|key)$/.test(file),
  )
  assert(forbidden.length === 0, `发布包包含不应发布的文件：${forbidden.join(', ')}`)
  const modelDoc = readFileSync(path.join(root, 'docs/本机模型.md'), 'utf8')
  assert(modelDoc.includes('只适用于完整源码仓库'), '本机模型文档必须说明准备和生成命令仅限源码仓库')
  const localModelDoc = readFileSync(path.join(root, 'local-llm/README.md'), 'utf8')
  assert(localModelDoc.includes('只适用于完整源码仓库'), 'local-llm/README.md 必须说明准备和启动命令仅限源码仓库')

  const packageJson = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'))
  assert(packageJson.version === JSON.parse(readFileSync(path.join(root, 'plugin.json'), 'utf8')).version, 'package.json 与 plugin.json 版本不一致')
  const version = checkReleaseVersion(`v${packageJson.version}`)
  assert(version === packageJson.version, '四个版本清单没有通过发布版本核对')

  writeFileSync(path.join(prefix, 'package.json'), JSON.stringify({ private: true, type: 'module' }, null, 2))
  run('npm', ['install', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund', '--prefix', prefix, packageFile], {
    cwd: prefix,
    timeout: 300_000,
  })

  const installedRoot = path.join(prefix, 'node_modules/onebis')
  const installedPackage = JSON.parse(readFileSync(path.join(installedRoot, 'package.json'), 'utf8'))
  assert(installedPackage.name === 'onebis', '消费者安装的包名不是 onebis')
  const lockProbe = path.join(temporary, 'lock-probe.mjs')
  writeFileSync(lockProbe, `
    import { mkdtempSync, realpathSync, rmSync } from 'node:fs'
    import { tmpdir } from 'node:os'
    import path from 'node:path'
    const dir = mkdtempSync(path.join(tmpdir(), 'onebis-installed-lock-'))
    process.env.STUDIO_CONTENT_ROOT = dir
    const { withFileLock } = await import(${JSON.stringify(pathToFileURL(path.join(installedRoot, 'dist/core/fileLock.js')).href)})
    const { CONTENT_ROOT } = await import(${JSON.stringify(pathToFileURL(path.join(installedRoot, 'dist/paths.js')).href)})
    if (realpathSync(CONTENT_ROOT) !== realpathSync(dir)) throw new Error('锁探针没有使用临时内容根')
    await withFileLock('package-check', async () => {})
    rmSync(dir, { recursive: true, force: true })
  `)
  run(process.execPath, [lockProbe], { cwd: prefix, timeout: 30_000 })

  const launcher = path.join(installedRoot, 'bin/onebis-mcp-server.mjs')
  const studioLauncher = path.join(installedRoot, 'bin/onebis-studio.mjs')
  assert(existsSync(launcher), '消费者目录缺少 MCP 启动器')
  assert(existsSync(studioLauncher), '消费者目录缺少完整工作台启动器')

  const firstRunHome = path.join(temporary, 'first-run-home')
  const firstRunConfig = path.join(temporary, 'first-run-config')
  mkdirSync(firstRunHome, { recursive: true })
  mkdirSync(firstRunConfig, { recursive: true })
  const mcpPort = await unusedPort()
  studio = spawn(process.execPath, [studioLauncher, '--no-open', '--port', '0'], {
    cwd: prefix,
    env: {
      ...environment,
      HOME: firstRunHome,
      STUDIO_CONFIG_DIR: firstRunConfig,
      STUDIO_CONTENT_ROOT: '',
      ONEBIS_MCP_PORT: String(mcpPort),
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let studioOutput = ''
  studio.stdout.on('data', (chunk) => { studioOutput += String(chunk) })
  studio.stderr.on('data', (chunk) => { studioOutput += String(chunk) })
  const studioOrigin = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`完整工作台启动超时\n${studioOutput}`)), 30_000)
    studio.once('exit', (code) => reject(new Error(`完整工作台提前退出（${code}）\n${studioOutput}`)))
    studio.stdout.on('data', () => {
      const match = /http:\/\/127\.0\.0\.1:(\d+)\//.exec(studioOutput)
      if (match) {
        clearTimeout(timer)
        resolve(`http://127.0.0.1:${match[1]}`)
      }
    })
  })
  const homeResponse = await fetch(`${studioOrigin}/`)
  const homeHtml = await homeResponse.text()
  assert(homeResponse.ok && homeHtml.includes('id="root"'), '生产工作台首页没有返回前端入口')
  assert(homeResponse.headers.get('cache-control') === 'no-store', '首页 HTML 不应被缓存')
  const assetPath = /src="(\/assets\/[^"]+\.js)"/.exec(homeHtml)?.[1]
  assert(assetPath, '首页没有引用构建后的 JavaScript 资源')
  const assetResponse = await fetch(`${studioOrigin}${assetPath}`)
  assert(assetResponse.ok, `构建资源无法读取：${assetPath}`)
  assert((assetResponse.headers.get('cache-control') ?? '').includes('immutable'), '哈希资源应使用长期缓存')
  const deepLink = await fetch(`${studioOrigin}/x/posts/example`)
  assert(deepLink.ok && (await deepLink.text()).includes('id="root"'), '前端深层链接没有回退到首页')
  const missingAsset = await fetch(`${studioOrigin}/assets/not-built.js`)
  assert(missingAsset.status === 404, '不存在的静态资源不应返回前端 HTML')
  const unauthorized = await fetch(`${studioOrigin}/api/settings`)
  assert(unauthorized.status === 401, `未认证的 Desk API 应返回 401，实际为 ${unauthorized.status}`)
  await unauthorized.arrayBuffer()
  const settingsResponse = await fetch(`${studioOrigin}/api/settings`, { headers: deskHeaders })
  assert(settingsResponse.ok, '生产工作台设置接口不可用')
  const settings = await settingsResponse.json()
  const firstRunRoot = path.join(firstRunHome, 'Onebis')
  assert(realpathSync(settings.contentRoot.path) === realpathSync(firstRunRoot), `首次启动没有使用 ~/Onebis：${JSON.stringify(settings.contentRoot)}`)
  assert(existsSync(path.join(firstRunRoot, 'x')), '首次启动没有复制完整示例目录')
  assert(existsSync(path.join(firstRunConfig, 'settings.json')), '首次启动没有保存默认稿件目录')

  let mcpState = await waitForMcpState(studioOrigin, 'ready')
  const endpointPort = Number(new URL(mcpState.endpoint).port)
  assert(endpointPort === mcpPort && studioOutput.includes(`MCP：${mcpState.endpoint}`), '启动输出、测试端口与状态接口不一致')
  const mcpConfigResponse = await fetch(`${studioOrigin}/api/mcp/config?host=generic&transport=http`, { headers: deskHeaders })
  const mcpConfig = await mcpConfigResponse.json()
  assert(mcpConfig.text.includes(mcpState.endpoint), 'MCP 配置没有使用实际监听端口')
  const stopResponse = await fetch(`${studioOrigin}/api/mcp/stop`, {
    method: 'POST',
    headers: { ...deskHeaders, origin: studioOrigin, 'content-type': 'application/json' },
    body: '{}',
  })
  assert(stopResponse.ok, '通过 Desk 停止 MCP 失败')
  mcpState = await waitForMcpState(studioOrigin, 'stopped')
  assert(mcpState.pid === null, 'MCP 停止后仍保留进程号')
  const startResponse = await fetch(`${studioOrigin}/api/mcp/start`, {
    method: 'POST',
    headers: { ...deskHeaders, origin: studioOrigin, 'content-type': 'application/json' },
    body: '{}',
  })
  assert(startResponse.ok, '通过 Desk 重新启动 MCP 失败')
  await waitForMcpState(studioOrigin, 'ready')

  const missingRoot = path.join(temporary, 'missing-content-root')
  const invalidRoot = spawnSync(process.execPath, [studioLauncher, '--no-open', '--content-root', missingRoot], {
    cwd: prefix,
    env: { ...environment, STUDIO_CONTENT_ROOT: '', ONEBIS_MCP_PORT: String(mcpPort) },
    encoding: 'utf8',
    timeout: 30_000,
  })
  assert(invalidRoot.status !== 0 && invalidRoot.stderr.includes('这个目录不存在'), `显式指定不存在的目录时应拒绝启动：${invalidRoot.stdout}\n${invalidRoot.stderr}`)

  await terminate(studio)
  studio = null

  const withoutRoot = spawnSync(process.execPath, [launcher], {
    cwd: prefix,
    env: { ...environment, STUDIO_CONTENT_ROOT: '', STUDIO_CONFIG_DIR: configRoot },
    encoding: 'utf8',
    timeout: 30_000,
  })
  assert(withoutRoot.status !== 0 && withoutRoot.stderr.includes('尚未指定稿件目录'), `独立 MCP 未阻止默认写入示例目录：${withoutRoot.stdout}\n${withoutRoot.stderr}`)

  const withoutRootWithParent = spawnSync(process.execPath, [launcher, '--parent-pid', String(process.pid)], {
    cwd: prefix,
    env: { ...environment, STUDIO_CONTENT_ROOT: '', STUDIO_CONFIG_DIR: configRoot },
    encoding: 'utf8',
    timeout: 30_000,
  })
  assert(withoutRootWithParent.status !== 0 && withoutRootWithParent.stderr.includes('尚未指定稿件目录'), `父进程参数不能绕过目录检查：${withoutRootWithParent.stdout}\n${withoutRootWithParent.stderr}`)

  server = spawn(process.execPath, [launcher], {
    cwd: prefix,
    env: { ...environment, ONEBIS_MCP_PORT: '0' },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let stderr = ''
  server.stderr.on('data', (chunk) => {
    stderr += String(chunk)
  })
  const port = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`等待 MCP 启动超时\n${stderr}`)), 30_000)
    server.once('error', reject)
    server.on('exit', (code) => reject(new Error(`MCP 启动器提前退出（${code}）\n${stderr}`)))
    server.stderr.on('data', () => {
      const match = /127\.0\.0\.1:(\d+)/.exec(stderr)
      if (match) {
        clearTimeout(timer)
        resolve(Number(match[1]))
      }
    })
  })

  const { Client } = await import('@modelcontextprotocol/client')
  const { StreamableHTTPClientTransport } = await import('@modelcontextprotocol/client')
  const { StdioClientTransport } = await import('@modelcontextprotocol/client/stdio')
  const endpoint = `http://127.0.0.1:${port}/mcp`
  const client = new Client({ name: 'onebis-package-check', version: '1.0.0' })
  await client.connect(new StreamableHTTPClientTransport(new URL(endpoint), {
    requestInit: { headers: mcpHeaders },
  }))
  const tools = await client.listTools()
  const names = tools.tools.map((tool) => tool.name)
  assert(names.includes('health') && names.includes('list_channels'), `HTTP 工具列表不完整：${names.join(', ')}`)
  const health = await client.callTool({ name: 'health', arguments: {} })
  const healthBody = health.structuredContent
  assert(healthBody?.ok && healthBody.data?.channelCount === 16, `health 返回异常：${JSON.stringify(healthBody)}`)
  await client.close()

  const stdio = new Client({ name: 'onebis-package-stdio-check', version: '1.0.0' })
  const stdioTransport = new StdioClientTransport({
    command: process.execPath,
    args: [path.join(installedRoot, 'bin/onebis-mcp-stdio.mjs')],
    cwd: prefix,
    env: { ...environment, ONEBIS_MCP_URL: endpoint },
    stderr: 'pipe',
  })
  await stdio.connect(stdioTransport)
  const stdioTools = await stdio.listTools()
  assert(stdioTools.tools.some((tool) => tool.name === 'export_item'), 'stdio 桥接后缺少 export_item')
  await stdio.close()

  process.env.ONEBIS_MCP_PORT = String(port)
  process.env.ONEBIS_MCP_TOKEN = environment.ONEBIS_MCP_TOKEN
  const { runDoctor } = await import(pathToFileURL(path.join(installedRoot, 'dist/mcpDoctor.js')).href)
  const doctor = await runDoctor()
  assert(doctor.ok, `npm 包内 MCP 自检失败：${JSON.stringify(doctor.checks)}`)

  console.log(`发布包检查通过：${actualTarball}，${entries.size} 个文件；HTTP ${names.length} 个工具，16 个平台；stdio 与 doctor 正常。`)
  console.log(`消费者安装目录：${installedRoot}`)
} finally {
  await terminate(studio)
  await terminate(server)
  rmSync(temporary, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
}
