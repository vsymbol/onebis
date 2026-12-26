import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

/**
 * 样式契约：字面量只在 theme.css、投影不含环与高光、材质只读 --backdrop-*、用到的视觉令牌都已在清单中归族。
 */
const styles = join(dirname(fileURLToPath(import.meta.url)), '../../web/src/styles')
const theme = readFileSync(join(styles, 'theme.css'), 'utf8')
const base = readFileSync(join(styles, 'base.css'), 'utf8')
const components = readFileSync(join(styles, 'components.css'), 'utf8')
const manifest = JSON.parse(readFileSync(join(styles, 'layers.manifest.json'), 'utf8')) as {
  families: Record<string, string[]>
  scan: string[]
  ignore?: string[]
  nonVisual?: string[]
}

const familyOf = (name: string) => {
  for (const [family, names] of Object.entries(manifest.families)) {
    for (const entry of names) {
      if (entry.endsWith('*') ? name.startsWith(entry.slice(0, -1)) : entry === name) return family
    }
  }
  return null
}

test('组件样式不写颜色字面量，只读主题令牌', () => {
  for (const [name, css] of [
    ['base.css', base],
    ['components.css', components],
  ]) {
    const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '')
    expect(withoutComments, `${name} 有颜色字面量`).not.toMatch(/#[0-9a-fA-F]{3,8}\b|\brgba?\(|\bhsla?\(|\boklch\(/)
  }
})

test('投影令牌不焊环与高光，环与顶光各自成令牌', () => {
  const shadowDefs = [...theme.matchAll(/--shadow-[\w-]+:\s*([^;]+);/g)].map((m) => m[1])
  expect(shadowDefs.length).toBeGreaterThan(0)
  for (const value of shadowDefs) {
    for (const layer of value.split(',')) {
      const t = layer.trim()
      expect(t, `投影里混了环：${value}`).not.toMatch(/^(inset\s+)?0\s+0\s+0\s+/)
      expect(t, `投影里混了高光：${value}`).not.toMatch(/^inset\s+0\s+-?1px\s+0\s+/)
    }
  }
  expect(theme).toMatch(/--highlight-top:\s*inset 0 1px 0 var\(--color-highlight\);/)
  expect(theme).toMatch(/--ring-hover:\s*0 0 0 2px var\(--color-ink-2\);/)
  expect(theme).not.toContain('--shadow-hover-ring')
})

test('材质只读 --backdrop-* 令牌，并保留降低透明度回退', () => {
  for (const css of [base, components]) {
    for (const m of css.matchAll(/backdrop-filter:\s*([^;]+);/g)) {
      expect(m[1].trim(), 'backdrop-filter 必须读材质令牌').toMatch(/^(none|var\(--backdrop-[\w-]+\))$/)
    }
  }
  const blurred = [...theme.matchAll(/--(backdrop-[\w-]+):\s*[^;]*blur\(/g)].map((m) => `--${m[1]}`)
  expect(blurred.length).toBeGreaterThan(0)
  const fallback = theme.slice(theme.indexOf('prefers-reduced-transparency: reduce'))
  for (const name of blurred) {
    expect(familyOf(name)).toBe('material')
    expect(fallback).toContain(`${name}: none;`)
  }
})

test('本端用到的视觉令牌都在清单里归族', () => {
  const nonVisual = new Set(manifest.nonVisual ?? [])
  for (const css of [base, components]) {
    for (const m of css.matchAll(/var\((--(?:color|shadow|ring|backdrop|highlight)-[\w-]+)/g)) {
      if (nonVisual.has(m[1])) continue
      expect(familyOf(m[1]), `${m[1]} 未归族`).not.toBeNull()
    }
  }
  for (const family of ['bg', 'surface', 'overlay', 'material', 'line', 'elevation', 'fg', 'state', 'texture', 'semantic']) {
    expect(manifest.families[family], `缺少 ${family} 族`).toBeTruthy()
  }
})