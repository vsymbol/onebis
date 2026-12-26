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

test('首次发布说明只把 0.0.0 用于占名，正式版本由标签工作流发布', () => {
  const text = readFileSync(path.join(studioRoot, 'CONTRIBUTING.md'), 'utf8')
  const section = text.split('### 创建 npm 包并配置可信发布')[1]?.split('### 发布版本')[0] ?? ''
  expect(section).toContain('不要人工发布正式的 `0.1.0`')
  expect(section).toContain('npm version 0.0.0 --no-git-tag-version')
  expect(section).toContain('npm publish --ignore-scripts --access public')
  expect(section).toContain('不要把这个参数用于正式版本的标签发布')
  expect(section).toContain('正式版本只由后面的标签工作流发布')
})

test('Onebis 说明不提到包外的内容包或仓库规则', () => {
  const tokens = ['app_client', '../shared', '.cursor/rules', 'onebis/skills']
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

test('docs/ 只收录 README 或 CONTRIBUTING 索引的公开文档', () => {
  const docsDir = path.join(studioRoot, 'docs')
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
