import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { copyZh } from '../../web/src/lib/copy/zh.ts'
import {
  colorSchemeAfterToggle,
  contentFromPreference,
  preferenceFromStored,
  renderedScheme,
} from '../../web/src/lib/colorScheme.ts'

const root = dirname(fileURLToPath(import.meta.url))

test('点一次改成当前画面的反面，和系统相同就不保存', () => {
  expect(colorSchemeAfterToggle('light', 'light')).toBe('dark')
  expect(colorSchemeAfterToggle('dark', 'light')).toBe('system')
  expect(colorSchemeAfterToggle('dark', 'dark')).toBe('light')
  expect(colorSchemeAfterToggle('light', 'dark')).toBe('system')
})

test('主题偏好有三种取值，缺省跟随系统', () => {
  expect(preferenceFromStored('light')).toBe('light')
  expect(preferenceFromStored('dark')).toBe('dark')
  expect(preferenceFromStored(null)).toBe('system')
  expect(preferenceFromStored('system')).toBe('system')
  expect(contentFromPreference('system')).toBe('light dark')
  expect(contentFromPreference('light')).toBe('light')
  expect(contentFromPreference('dark')).toBe('dark')
})

test('渲染时按字面记录取明暗，跟随系统时用系统值', () => {
  expect(renderedScheme('dark', 'dark')).toBe('dark')
  expect(renderedScheme('light dark', 'dark')).toBe('dark')
  expect(renderedScheme('light dark', 'light')).toBe('light')
})

test('首屏脚本在模块之前把本机记录写进 color-scheme', () => {
  const html = readFileSync(join(root, '../../web/index.html'), 'utf8')
  const meta = html.indexOf('<meta name="color-scheme" content="light dark"')
  const boot = html.indexOf('localStorage.getItem(\'color-scheme\') ?? \'light dark\'')
  const module = html.indexOf('<script type="module"')
  expect(meta).toBeGreaterThan(-1)
  expect(boot).toBeGreaterThan(meta)
  expect(module).toBeGreaterThan(boot)
  expect(html.slice(boot - 80, boot)).not.toContain('type="module"')
  expect(copyZh.switchToDark).toBe('切换到暗色')
  expect(copyZh.switchToLight).toBe('切换到亮色')
})
