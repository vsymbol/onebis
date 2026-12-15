import { existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { afterEach, expect, test } from 'vitest'
import {
  browseDirectory,
  EXAMPLES_DIR,
  checkContentRoot,
  initializeUserContentRoot,
  readSettings,
  resolveContentRoot,
  settingsFile,
  writeSettings,
  InvalidSettingsError,
} from '../src/config.ts'

const savedConfigDir = process.env.STUDIO_CONFIG_DIR
const savedContentRoot = process.env.STUDIO_CONTENT_ROOT
const tempDirs: string[] = []

function tempDir(prefix: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

afterEach(() => {
  if (savedConfigDir == null) delete process.env.STUDIO_CONFIG_DIR
  else process.env.STUDIO_CONFIG_DIR = savedConfigDir
  if (savedContentRoot == null) delete process.env.STUDIO_CONTENT_ROOT
  else process.env.STUDIO_CONTENT_ROOT = savedContentRoot
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

test('内容根按环境变量、设置文件、随包示例的顺序取值', () => {
  const envDir = tempDir('onebis-env-')
  const settingsDir = tempDir('onebis-settings-')
  const env = resolveContentRoot(envDir, { contentRoot: settingsDir })
  expect(env).toEqual({ root: realpathSync(envDir) })

  const fromSettings = resolveContentRoot('', { contentRoot: settingsDir })
  expect(fromSettings).toEqual({ root: realpathSync(settingsDir) })

  const fallback = resolveContentRoot('', {})
  expect(fallback).toEqual({ root: EXAMPLES_DIR })
})

test('设置文件放在 STUDIO_CONFIG_DIR 下，并能读回内容目录', () => {
  const dir = tempDir('onebis-config-')
  process.env.STUDIO_CONFIG_DIR = dir
  expect(settingsFile()).toBe(path.join(dir, 'settings.json'))
  expect(readSettings()).toEqual({})

  const contentDir = tempDir('onebis-settings-')
  writeSettings({ contentRoot: contentDir })
  expect(readSettings()).toEqual({ contentRoot: contentDir })
  expect(resolveContentRoot('', readSettings())).toEqual({ root: realpathSync(contentDir) })
})

test('生产首次启动只向空的用户目录复制示例，不覆盖已有文件', () => {
  const configDir = tempDir('onebis-first-run-config-')
  const home = tempDir('onebis-first-run-home-')
  const contentRoot = path.join(home, 'Onebis')
  process.env.STUDIO_CONFIG_DIR = configDir
  process.env.STUDIO_CONTENT_ROOT = contentRoot
  expect(initializeUserContentRoot(home)).toBeNull()
  expect(readSettings()).toEqual({})

  delete process.env.STUDIO_CONTENT_ROOT
  expect(initializeUserContentRoot(home)).toBe(contentRoot)
  expect(existsSync(path.join(contentRoot, 'x'))).toBe(true)
  expect(readSettings()).toEqual({ contentRoot })

  writeFileSync(path.join(contentRoot, 'keep.txt'), 'keep', 'utf8')
  writeSettings({ contentRoot })
  delete process.env.STUDIO_CONTENT_ROOT
  expect(initializeUserContentRoot(home)).toBeNull()
  expect(readFileSync(path.join(contentRoot, 'keep.txt'), 'utf8')).toBe('keep')

  rmSync(path.join(contentRoot, 'x'), { recursive: true, force: true })
  writeSettings({})
  delete process.env.STUDIO_CONTENT_ROOT
  expect(initializeUserContentRoot(home)).toBe(contentRoot)
  expect(existsSync(path.join(contentRoot, 'x'))).toBe(false)
  expect(readFileSync(path.join(contentRoot, 'keep.txt'), 'utf8')).toBe('keep')
})

test('损坏的设置文件明确报错，不回退到随包示例目录', () => {
  const dir = tempDir('onebis-bad-settings-')
  process.env.STUDIO_CONFIG_DIR = dir
  writeFileSync(settingsFile(), '{not-json', 'utf8')
  expect(() => readSettings()).toThrow(InvalidSettingsError)
  expect(() => resolveContentRoot('', readSettings())).toThrow(/设置文件|settings\.json/)
  const override = tempDir('onebis-env-override-')
  expect(resolveContentRoot(override)).toEqual({ root: realpathSync(override) })
  process.env.STUDIO_CONTENT_ROOT = override
  expect(initializeUserContentRoot()).toBeNull()
})

test('内容目录只接受已存在、可写的绝对路径，示例目录同样可用', () => {
  expect(checkContentRoot('')).toEqual({ ok: false, error: 'contentRootEmpty' })
  expect(checkContentRoot('relative/path')).toEqual({ ok: false, error: 'contentRootAbsolute' })
  expect(checkContentRoot(path.join(tmpdir(), 'onebis-missing-dir'))).toEqual({
    ok: false,
    error: 'contentRootMissing',
  })
  expect(checkContentRoot(EXAMPLES_DIR)).toEqual({ ok: true, path: realpathSync(EXAMPLES_DIR) })
  expect(checkContentRoot(path.join(EXAMPLES_DIR, 'wechat'))).toEqual({
    ok: true,
    path: realpathSync(path.join(EXAMPLES_DIR, 'wechat')),
  })

  const dir = tempDir('onebis-root-')
  expect(checkContentRoot(dir)).toEqual({ ok: true, path: realpathSync(dir) })

  const file = path.join(dir, 'note.txt')
  writeFileSync(file, 'x', 'utf8')
  expect(checkContentRoot(file)).toEqual({ ok: false, error: 'contentRootNotDirectory' })

  const link = path.join(dir, 'examples-link')
  symlinkSync(EXAMPLES_DIR, link, 'dir')
  expect(checkContentRoot(link)).toEqual({ ok: true, path: realpathSync(EXAMPLES_DIR) })
})

test('浏览目录只列出非隐藏子目录，并按名称排序', () => {
  const parent = tempDir('onebis-browse-')
  mkdirSync(path.join(parent, 'zeta'))
  mkdirSync(path.join(parent, 'alpha'))
  mkdirSync(path.join(parent, '.hidden'))
  writeFileSync(path.join(parent, 'file.txt'), 'x', 'utf8')

  const listed = browseDirectory(parent)
  expect(listed.ok).toBe(true)
  if (!listed.ok) return
  expect(listed.entries.map((entry) => entry.name)).toEqual(['alpha', 'zeta'])
  expect(listed.entries[0]?.path).toBe(path.join(parent, 'alpha'))

  expect(browseDirectory(path.join(parent, 'file.txt'))).toEqual({
    ok: false,
    error: 'browsePathNotDirectory',
  })
  expect(browseDirectory(path.join(parent, 'missing'))).toEqual({
    ok: false,
    error: 'browsePathMissing',
  })
  expect(browseDirectory('relative/path')).toEqual({ ok: false, error: 'browsePathAbsolute' })
})
