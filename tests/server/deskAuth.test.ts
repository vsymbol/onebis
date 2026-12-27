import { request as httpRequest } from 'node:http'
import { createServer as createNetServer } from 'node:net'
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, expect } from 'vitest'
import { listenDesk } from '../../src/server/desk.ts'
import { deskLaunchUrl, deskToken } from '../../src/server/deskAuth.ts'
import { readToken } from '../../src/core/secrets.ts'
import { DESK_AUTH_COOKIE, DESK_SESSION_PATH } from '../../src/http.ts'
import { fetchWithoutDeskAuth } from '../deskFetch.ts'

const studioRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

async function withDesk(run: (origin: string) => Promise<void>) {
  const desk = await listenDesk(0)
  try {
    await run(`http://127.0.0.1:${desk.port}`)
  } finally {
    await desk.close()
  }
}

/** 启动真实的开发服务器子进程，返回终端里那条带令牌的启动地址。 */
async function startDevDesk(args: string[], env: NodeJS.ProcessEnv = {}) {
  const child = spawn(process.execPath, ['--import', 'tsx', 'src/server/desk.ts', ...args], {
    cwd: studioRoot,
    env: {
      ...process.env,
      ONEBIS_MCP_PORT: '0',
      STUDIO_CONTENT_ROOT: path.join(studioRoot, 'examples'),
      ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  let output = ''
  const url = await new Promise<URL>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`等待开发服务启动超时\n${output}`)), 30_000)
    child.stdout.on('data', (chunk) => {
      output += String(chunk)
      const match = /Onebis 已在本机打开：(http:\/\/127\.0\.0\.1:\d+\/#access_token=\S+)/.exec(output)
      if (!match) return
      clearTimeout(timer)
      resolve(new URL(match[1]!))
    })
    child.stderr.on('data', (chunk) => { output += String(chunk) })
    child.once('exit', (code) => {
      clearTimeout(timer)
      reject(new Error(`开发服务提前退出（${code}）\n${output}`))
    })
  })
  return {
    url,
    close: () => new Promise<void>((resolve) => {
      if (child.exitCode !== null || child.signalCode !== null) return resolve()
      const timer = setTimeout(() => {
        if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL')
      }, 5000)
      timer.unref()
      child.once('exit', () => {
        clearTimeout(timer)
        resolve()
      })
      child.kill('SIGTERM')
    }),
  }
}

function unusedPort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createNetServer()
    server.once('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      const port = typeof address === 'object' && address ? address.port : 0
      server.close((error) => (error ? reject(error) : resolve(port)))
    })
  })
}

async function waitForBrowserLog(file: string): Promise<void> {
  const deadline = Date.now() + 10_000
  while (!existsSync(file)) {
    if (Date.now() > deadline) throw new Error('等待浏览器打开超时')
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
}

function bearer(token = process.env.ONEBIS_DESK_TOKEN!): HeadersInit {
  return { authorization: `Bearer ${token}` }
}

test('Desk 数据和事件接口拒绝没有有效凭据的请求', async () => {
  await withDesk(async (origin) => {
    for (const path of ['/api/settings', '/api/events', '/media/x/01/assets/missing.png', '/platform-assets/x/missing.png']) {
      const response = await fetchWithoutDeskAuth(`${origin}${path}`)
      expect(response.status, path).toBe(401)
      expect(response.headers.get('www-authenticate')).toContain('Bearer')
      expect(response.headers.get('cache-control')).toBe('no-store')
      const body = await response.json() as { code: string }
      expect(body.code).toBe('desk_unauthorized')
    }
    const wrong = await fetchWithoutDeskAuth(`${origin}/api/settings`, { headers: bearer('wrong-token') })
    expect(wrong.status).toBe(401)
    const correct = await fetchWithoutDeskAuth(`${origin}/api/settings`, { headers: bearer() })
    expect(correct.status).toBe(200)
    await correct.arrayBuffer()
  })
})

test('会话兑换设置 HttpOnly 同源 Cookie，Cookie 可以读取 API 和媒体', async () => {
  await withDesk(async (origin) => {
    const denied = await fetchWithoutDeskAuth(`${origin}${DESK_SESSION_PATH}`, { method: 'POST' })
    expect(denied.status).toBe(401)
    expect(denied.headers.get('set-cookie')).toBeNull()
    await denied.arrayBuffer()

    const exchanged = await fetchWithoutDeskAuth(`${origin}${DESK_SESSION_PATH}`, {
      method: 'POST',
      headers: bearer(),
    })
    expect(exchanged.status).toBe(200)
    const setCookie = exchanged.headers.get('set-cookie') ?? ''
    expect(setCookie).toContain(`${DESK_AUTH_COOKIE}=`)
    expect(setCookie).toContain('HttpOnly')
    expect(setCookie).toContain('SameSite=Strict')
    expect(setCookie).toContain('Max-Age=31536000')
    expect(setCookie).toContain('Path=/')
    expect(setCookie).not.toContain('Secure')
    const cookie = setCookie.split(';', 1)[0]!
    await exchanged.arrayBuffer()

    const settings = await fetchWithoutDeskAuth(`${origin}/api/settings`, { headers: { cookie } })
    expect(settings.status).toBe(200)
    await settings.arrayBuffer()
    const media = await fetchWithoutDeskAuth(`${origin}/media/x/01/assets/missing.png`, { headers: { cookie } })
    expect(media.status).toBe(404)
    const forged = await fetchWithoutDeskAuth(`${origin}/api/settings`, {
      headers: { cookie: `${DESK_AUTH_COOKIE}=wrong-token` },
    })
    expect(forged.status).toBe(401)
    await forged.arrayBuffer()
  })
})

test('开发服务器打印的启动链接可以直接解锁', async () => {
  const desk = await startDevDesk(['0'], { ONEBIS_DESK_TOKEN: 'onebis-child-desk-token' })
  try {
    const token = decodeURIComponent(desk.url.hash.slice('#access_token='.length))
    expect(token).toBe('onebis-child-desk-token')
    const anonymous = await fetchWithoutDeskAuth(`${desk.url.origin}/api/settings`)
    expect(anonymous.status).toBe(401)
    await anonymous.arrayBuffer()
    const authorized = await fetchWithoutDeskAuth(`${desk.url.origin}/api/settings`, {
      headers: { authorization: `Bearer ${token}` },
    })
    expect(authorized.status).toBe(200)
    await authorized.arrayBuffer()
  } finally {
    desk.close()
  }
}, 40_000)

test.skipIf(process.platform === 'win32')('启动后用默认浏览器打开带令牌的地址，--no-open 和测试端口不打开', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'onebis-open-'))
  const log = path.join(dir, 'opened.txt')
  for (const name of ['open', 'xdg-open']) {
    writeFileSync(path.join(dir, name), `#!/bin/sh\nprintf '%s\\n' "$@" >> "${log}"\n`, { mode: 0o755 })
  }
  const stub = { PATH: `${dir}:${process.env.PATH}` }
  try {
    const opening = await startDevDesk([String(await unusedPort())], stub)
    try {
      await waitForBrowserLog(log)
      expect(readFileSync(log, 'utf8').trim()).toBe(opening.url.href)
    } finally {
      opening.close()
    }

    rmSync(log, { force: true })
    for (const args of [['0'], [String(await unusedPort()), '--no-open']]) {
      const quiet = await startDevDesk(args, stub)
      try {
        await new Promise((resolve) => setTimeout(resolve, 500))
        expect(existsSync(log), args.join(' ')).toBe(false)
      } finally {
        quiet.close()
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}, 40_000)

test('Desk 令牌优先用环境变量，否则由本地令牌文件生成一次并复用', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'onebis-desk-token-'))
  const savedToken = process.env.ONEBIS_DESK_TOKEN
  const savedConfigDir = process.env.STUDIO_CONFIG_DIR
  process.env.STUDIO_CONFIG_DIR = dir
  try {
    expect(deskToken()).toBe(savedToken)
    expect(existsSync(path.join(dir, 'tokens.json'))).toBe(false)

    delete process.env.ONEBIS_DESK_TOKEN
    const generated = deskToken()
    expect(generated).toMatch(/^[\w-]{43}$/)
    expect(readToken('desk')).toBe(generated)
    expect(deskToken()).toBe(generated)
  } finally {
    if (savedToken === undefined) delete process.env.ONEBIS_DESK_TOKEN
    else process.env.ONEBIS_DESK_TOKEN = savedToken
    if (savedConfigDir === undefined) delete process.env.STUDIO_CONFIG_DIR
    else process.env.STUDIO_CONFIG_DIR = savedConfigDir
    rmSync(dir, { recursive: true, force: true })
  }
})

test('未设置环境变量时，Desk 与 MCP 令牌写入用户配置目录并在重启后复用', async () => {
  const configDir = mkdtempSync(path.join(tmpdir(), 'onebis-token-file-'))
  const env = { STUDIO_CONFIG_DIR: configDir, ONEBIS_DESK_TOKEN: '', ONEBIS_MCP_TOKEN: '' }
  const savedTokens = async () => {
    const file = path.join(configDir, 'tokens.json')
    const deadline = Date.now() + 10_000
    while (Date.now() < deadline) {
      if (existsSync(file)) {
        const parsed = JSON.parse(readFileSync(file, 'utf8')) as { desk?: string; mcp?: string }
        if (parsed.desk && parsed.mcp) return parsed
      }
      await new Promise((resolve) => setTimeout(resolve, 50))
    }
    throw new Error('等待令牌文件写入超时')
  }
  try {
    let deskTokenValue = ''
    const first = await startDevDesk(['0', '--no-open'], env)
    try {
      deskTokenValue = decodeURIComponent(first.url.hash.slice('#access_token='.length))
      const saved = await savedTokens()
      expect(saved.desk).toBe(deskTokenValue)
      expect(saved.mcp).toMatch(/^[\w-]{43}$/)
      if (process.platform !== 'win32') {
        expect(statSync(path.join(configDir, 'tokens.json')).mode & 0o777).toBe(0o600)
        expect(statSync(configDir).mode & 0o777).toBe(0o700)
      }
    } finally {
      await first.close()
    }
    const second = await startDevDesk(['0', '--no-open'], env)
    try {
      expect(decodeURIComponent(second.url.hash.slice('#access_token='.length))).toBe(deskTokenValue)
    } finally {
      await second.close()
    }
  } finally {
    rmSync(configDir, { recursive: true, force: true })
  }
}, 40_000)

test('启动地址把访问令牌放在 URL 片段中，不放进查询参数', async () => {
  await withDesk(async (origin) => {
    const launch = new URL(deskLaunchUrl(Number(new URL(origin).port)))
    expect(launch.origin).toBe(origin)
    expect(launch.search).toBe('')
    expect(launch.hash).toBe(`#access_token=${encodeURIComponent(process.env.ONEBIS_DESK_TOKEN!)}`)
  })
})

test('会话接口只接受读取和兑换，其他方法返回 405', async () => {
  await withDesk(async (origin) => {
    const response = await fetchWithoutDeskAuth(`${origin}${DESK_SESSION_PATH}`, {
      method: 'DELETE',
      headers: bearer(),
    })
    expect(response.status).toBe(405)
    expect(response.headers.get('set-cookie')).toBeNull()
  })
})

test('伪造 Host 仍在认证前拒绝，携带令牌的跨端口写请求仍校验 Origin', async () => {
  await withDesk(async (origin) => {
    const port = Number(new URL(origin).port)
    const forgedRequest = (path: string) => new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = httpRequest({
        host: '127.0.0.1',
        port,
        path,
        headers: { Host: `attacker.example:${port}`, authorization: `Bearer ${process.env.ONEBIS_DESK_TOKEN}` },
      }, (res) => {
        let body = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => { body += chunk })
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body }))
      })
      req.on('error', reject)
      req.end()
    })
    const forged = await forgedRequest('/api/settings')
    expect(forged.status).toBe(403)
    expect(forged.body).not.toContain('contentRoot')
    expect((await forgedRequest(DESK_SESSION_PATH)).status).toBe(403)

    const foreign = await fetchWithoutDeskAuth(`${origin}/api/mcp/stop`, {
      method: 'POST',
      headers: { ...bearer(), origin: 'http://localhost:8801', 'content-type': 'application/json' },
      body: '{}',
    })
    expect(foreign.status).toBe(403)
    await foreign.arrayBuffer()
  })
})

test('Vite 不能通过 /@fs 或 /@id 直接读取稿件目录', async () => {
  const dir = path.join(process.env.STUDIO_CONTENT_ROOT!, 'x/items/_studio-auth-probe')
  const file = path.join(dir, 'content.json')
  mkdirSync(dir, { recursive: true })
  writeFileSync(file, JSON.stringify({ secret: 'must-not-leak' }))
  try {
    await withDesk(async (origin) => {
      for (const pathname of [
        `/@fs${file}`,
        `/@fs${file}?raw`,
        `/@id/${file}?import`,
        `/@fs${file.replaceAll('/', '%2F')}?raw`,
        `/@fs${file.replaceAll('/', '%2F')}?import`,
        `/@id/${file.replaceAll('/', '%2F')}?import`,
        `/@fs${path.join(dir, '..', '_studio-auth-probe/content.json')}`,
      ]) {
        const response = await fetchWithoutDeskAuth(`${origin}${pathname}`, { headers: bearer() })
        const body = await response.text()
        expect(body, pathname).not.toContain('must-not-leak')
        if (response.status === 200) expect(body, pathname).toContain('id="root"')
        else expect(response.status, pathname).toBe(404)
      }
      const client = await fetchWithoutDeskAuth(`${origin}/@vite/client`)
      expect(client.status).toBe(200)
      await client.arrayBuffer()
    })
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
