import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const studioRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

function markdownFiles(dir: string): string[] {
  const found: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.') || ['node_modules', 'dist', 'release'].includes(entry.name)) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) found.push(...markdownFiles(full))
    else if (entry.name.endsWith('.md')) found.push(full)
  }
  return found
}

test('Onebis 说明不指向包外的仓库路径', () => {
  const leaks: string[] = []
  const linkRe = /\[[^\]]*\]\(([^)\s]+)\)/g
  for (const file of markdownFiles(studioRoot)) {
    const text = readFileSync(file, 'utf8')
    const rel = path.relative(studioRoot, file)
    for (const match of text.matchAll(linkRe)) {
      const target = match[1].split('#')[0]
      if (!target || target.startsWith('#') || /^https?:\/\//.test(target) || target.startsWith('mailto:')) continue
      const resolved = path.resolve(path.dirname(file), target)
      const inside = resolved === studioRoot || resolved.startsWith(studioRoot + path.sep)
      if (!inside) leaks.push(`${rel}: ${target} 指向包外`)
      else if (!existsSync(resolved)) leaks.push(`${rel}: ${target} 不存在`)
    }
  }
  expect(leaks).toEqual([])
})

test('Onebis 文档的本地 Markdown 锚点能够解析到现有标题', () => {
  const files = markdownFiles(studioRoot)
  const headings = new Map<string, Set<string>>()
  const slug = (text: string) => text
    .toLowerCase()
    .replace(/`([^`]+)`/g, '$1')
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .replace(/\s+/g, '-')
  for (const file of files) {
    const anchors = new Set<string>()
    for (const line of readFileSync(file, 'utf8').split('\n')) {
      const heading = line.match(/^#{1,6}\s+(.+?)\s*#*\s*$/)?.[1]
      if (heading) anchors.add(slug(heading))
    }
    headings.set(path.normalize(file), anchors)
  }

  const broken: string[] = []
  for (const file of files) {
    const text = readFileSync(file, 'utf8')
    for (const match of text.matchAll(/\[[^\]]*\]\(([^)\s]+)\)/g)) {
      const target = match[1]
      if (!target || /^https?:\/\//.test(target) || target.startsWith('mailto:')) continue
      const [filePart, anchor] = target.split('#')
      if (!anchor) continue
      const resolved = path.normalize(path.resolve(path.dirname(file), filePart || file))
      if (!headings.has(resolved)) continue
      if (!headings.get(resolved)?.has(decodeURIComponent(anchor))) {
        broken.push(`${path.relative(studioRoot, file)}: ${target}`)
      }
    }
  }
  expect(broken).toEqual([])
})

test('Onebis 公开文档不包含内部设计、主仓路径或私有发布流程', () => {
  const tokens = [
    'app_client',
    '../shared',
    '.cursor/rules',
    'onebis/skills',
    'VWeiwo',
    'docs/plans',
    '主仓',
    'Onebis品牌与传播',
    'Onebis中文文案规范',
    'Onebis界面文案规范',
    'Onebis宣传梳理',
    'Onebis公开仓库实现约定',
    'Onebis独立仓库与Submodule流程',
    'CSC_LINK',
    'CSC_KEY_PASSWORD',
    'APPLE_API_KEY_P8',
    'APPLE_API_KEY_ID',
    'APPLE_API_ISSUER',
    'Trusted Publisher',
  ]
  const hits: string[] = []
  for (const file of markdownFiles(studioRoot)) {
    const text = readFileSync(file, 'utf8')
    const rel = path.relative(studioRoot, file)
    for (const token of tokens) {
      if (text.includes(token)) hits.push(`${rel}: ${token}`)
    }
  }
  expect(hits).toEqual([])
})

test('Onebis 源码与脚本注释不引用主仓路径或内部文档', () => {
  const tokens = ['VWeiwo', 'onebis_content', 'docs/plans', '.cursor/rules', '主仓', 'Onebis品牌与传播', 'Onebis中文文案规范', 'Onebis宣传梳理', 'Onebis公开仓库实现约定', 'Onebis独立仓库与Submodule流程']
  const sourceDirs = ['src', 'web', 'electron', 'scripts']
  const hits: string[] = []
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (['node_modules', 'dist', 'release', '.tmp'].includes(entry.name)) return []
    const full = path.join(dir, entry.name)
    return entry.isDirectory() ? walk(full) : /\.(ts|tsx|mjs|cjs|js|css|html)$/.test(entry.name) ? [full] : []
  })
  for (const dir of sourceDirs) {
    for (const file of walk(path.join(studioRoot, dir))) {
      const text = readFileSync(file, 'utf8')
      const rel = path.relative(studioRoot, file)
      for (const token of tokens) {
        if (text.includes(token)) hits.push(`${rel}: ${token}`)
      }
    }
  }
  expect(hits).toEqual([])
})

test('docs/ 只收录 README 或 CONTRIBUTING 索引的公开文档', () => {
  const docsDir = path.join(studioRoot, 'docs')
  for (const name of ['品牌与传播.md', '中文文案规范.md', '发布说明模板.md']) {
    expect(existsSync(path.join(docsDir, name)), `${name} 应留在内部文档`).toBe(false)
  }
  const indexText = ['README.md', 'CONTRIBUTING.md']
    .map((name) => readFileSync(path.join(studioRoot, name), 'utf8'))
    .join('\n')
  const collect = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (entry.name.startsWith('.')) return []
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) return collect(full)
    return entry.isFile() ? [path.relative(studioRoot, full).split(path.sep).join('/')] : []
  })
  const unreferenced = collect(docsDir).filter((rel) => !indexText.includes(rel) && !indexText.includes(encodeURI(rel)))
  expect(unreferenced).toEqual([])
})
