import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'
import { expect, test } from 'vitest'

/**
 * 网页依赖预构建契约：web/vite.config.ts 关闭了 Vite 的依赖自动发现（noDiscovery: true），
 * 网页源码直接 import 的第三方 JS 依赖必须全部列进 optimizeDeps.include；
 * 漏列时开发模式直接加载依赖源码，依赖 CJS 子包的库会因缺少命名导出导致页面白屏。
 */
const root = join(dirname(fileURLToPath(import.meta.url)), '../..')
const config = readFileSync(join(root, 'web/vite.config.ts'), 'utf8')

const includeBlock = /optimizeDeps:\s*\{[\s\S]*?include:\s*\[([\s\S]*?)\]/.exec(config)?.[1] ?? ''
const include = [...includeBlock.matchAll(/'([^']+)'/g)].map((match) => match[1])

function sourceFiles(dir: string): string[] {
  const files: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) files.push(...sourceFiles(path))
    else if (/\.(ts|tsx|js|jsx|mts|mjs)$/.test(entry.name)) files.push(path)
  }
  return files
}

test('关闭依赖自动发现时，网页源码直接引用的第三方 JS 依赖都要列进 optimizeDeps.include', () => {
  expect(config).toMatch(/noDiscovery:\s*true/)
  const missing = new Map<string, string[]>()
  for (const file of sourceFiles(join(root, 'web/src'))) {
    const { importedFiles } = ts.preProcessFile(readFileSync(file, 'utf8'), true, true)
    for (const { fileName } of importedFiles) {
      if (fileName.startsWith('.') || fileName.startsWith('/') || fileName.startsWith('node:')) continue
      if (fileName.endsWith('.css') || fileName.includes('?')) continue
      if (include.includes(fileName)) continue
      missing.set(fileName, [...(missing.get(fileName) ?? []), relative(root, file)])
    }
  }
  expect([...missing], '把缺失的说明符补进 web/vite.config.ts 的 optimizeDeps.include（CSS 不用列）').toEqual([])
})

test('optimizeDeps.include 不重复', () => {
  expect(new Set(include).size).toBe(include.length)
})