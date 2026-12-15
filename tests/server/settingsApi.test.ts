import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, expect, test, vi } from 'vitest'
import { handleApi } from '../../src/server/api.ts'
import { CONTENT_ROOT } from '../../src/paths.ts'
import { EXAMPLES_DIR } from '../../src/config.ts'
import { defaultPlatformRail } from '../../src/core/manuscript.ts'

const originalConfigDir = process.env.STUDIO_CONFIG_DIR
const tempDirs: string[] = []

function tempDir(prefix: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  vi.unstubAllEnvs()
  if (originalConfigDir == null) delete process.env.STUDIO_CONFIG_DIR
  else process.env.STUDIO_CONFIG_DIR = originalConfigDir
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

function api(pathname: string, req?: { method?: string; body?: string }) {
  return handleApi(new URL(pathname, 'http://127.0.0.1'), req)
}

function bodyOf<T>(response: { body?: string } | null): T {
  return JSON.parse(response?.body ?? '{}') as T
}

test('设置接口返回当前稿件目录', () => {
  const response = api('/api/settings')
  expect(response?.status).toBe(200)
  const body = bodyOf<{
    contentRoot: { path: string; saved: string | null; exists: boolean; locked: boolean }
    home: string
    version: string
  }>(response)
  expect(body.contentRoot.path).toBe(CONTENT_ROOT)
  expect(body.contentRoot.exists).toBe(existsSync(CONTENT_ROOT))
  expect(body.contentRoot.locked).toBe(Boolean(process.env.STUDIO_CONTENT_ROOT?.trim()))
  expect(body.contentRoot.saved === null || typeof body.contentRoot.saved === 'string').toBe(true)
  expect(typeof body.home).toBe('string')
  expect(body.version).not.toBe('')
})

test('浏览接口列出子目录，并拒绝空路径和不存在的路径', () => {
  const parent = tempDir('onebis-browse-api-')
  mkdirSync(path.join(parent, 'project'))

  const listed = api(`/api/browse?path=${encodeURIComponent(parent)}`)
  expect(listed?.status).toBe(200)
  const entries = bodyOf<{ entries: { name: string; path: string }[] }>(listed).entries
  expect(entries.map((entry) => entry.name)).toContain('project')

  expect(api('/api/browse')?.status).toBe(400)
  expect(api(`/api/browse?path=${encodeURIComponent(path.join(parent, 'missing'))}`)?.status).toBe(400)
})

test('环境变量控制内容根时，设置接口拒绝修改', () => {
  const patch = api('/api/settings', {
    method: 'PATCH',
    body: JSON.stringify({ contentRoot: '/tmp' }),
  })
  expect(patch?.status).toBe(409)
})

test('平台顺序和隐藏项可以单独保存，非法列表不会覆盖设置', () => {
  vi.stubEnv('STUDIO_CONTENT_ROOT', '')
  process.env.STUDIO_CONFIG_DIR = tempDir('onebis-api-rail-')
  const rail = defaultPlatformRail()
  rail.order = ['zhihu', 'wechat', ...rail.order.slice(2)]
  rail.hidden = ['zhihu']

  const saved = api('/api/settings', {
    method: 'PATCH',
    body: JSON.stringify({ platformRail: rail }),
  })
  expect(saved?.status).toBe(200)
  expect(bodyOf<{ platformRail: unknown }>(saved).platformRail).toEqual(rail)

  const invalid = [
    { order: rail.order.slice(1), hidden: [] },
    { order: [...rail.order.slice(1), rail.order[1]], hidden: [] },
    { order: [...rail.order.slice(0, -1), 'unknown'], hidden: [] },
    { order: ['wechat', 'x', 'zhihu', ...rail.order.filter((line) => !['wechat', 'x', 'zhihu'].includes(line))], hidden: [] },
    { order: rail.order, hidden: ['zhihu', 'zhihu'] },
  ]
  for (const platformRail of invalid) {
    expect(api('/api/settings', { method: 'PATCH', body: JSON.stringify({ platformRail }) })?.status).toBe(400)
  }
  expect(bodyOf<{ platformRail: unknown }>(api('/api/settings')).platformRail).toEqual(rail)
})

test('保存平台设置时保留已保存的稿件目录', () => {
  vi.stubEnv('STUDIO_CONTENT_ROOT', '')
  process.env.STUDIO_CONFIG_DIR = tempDir('onebis-api-rail-root-')
  const contentDir = tempDir('onebis-api-content-for-rail-')
  const contentRoot = realpathSync(contentDir)

  expect(api('/api/settings', {
    method: 'PATCH',
    body: JSON.stringify({ contentRoot }),
  })?.status).toBe(200)
  expect(api('/api/settings', {
    method: 'PATCH',
    body: JSON.stringify({ platformRail: defaultPlatformRail() }),
  })?.status).toBe(200)

  expect(JSON.parse(readFileSync(path.join(process.env.STUDIO_CONFIG_DIR, 'settings.json'), 'utf8'))).toEqual({
    contentRoot,
    platformRail: defaultPlatformRail(),
  })
})

test('保存已有目录时写入设置文件，示例目录也能直接保存', () => {
  vi.stubEnv('STUDIO_CONTENT_ROOT', '')
  const configDir = tempDir('onebis-api-config-')
  const contentDir = tempDir('onebis-api-content-')
  process.env.STUDIO_CONFIG_DIR = configDir

  const examples = api('/api/settings', {
    method: 'PATCH',
    body: JSON.stringify({ contentRoot: EXAMPLES_DIR }),
  })
  expect(examples?.status).toBe(200)
  expect(bodyOf<{ contentRoot: { saved: string } }>(examples).contentRoot.saved).toBe(realpathSync(EXAMPLES_DIR))

  const saved = api('/api/settings', {
    method: 'PATCH',
    body: JSON.stringify({ contentRoot: contentDir }),
  })
  expect(saved?.status).toBe(200)
  const canonical = realpathSync(contentDir)
  expect(bodyOf<{ contentRoot: { saved: string } }>(saved).contentRoot.saved).toBe(canonical)
  expect(JSON.parse(readFileSync(path.join(configDir, 'settings.json'), 'utf8'))).toEqual({
    contentRoot: canonical,
  })
})

