import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const studioRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..')

const skippedDirs = new Set(['node_modules', 'dist', 'release', 'assets', '.git', '.tmp', 'test-results', '.venv', 'weights'])
const repoBoundaryTokens = [
  'app_client',
  '../shared',
  '.cursor/rules',
  'onebis/skills',
  'VWeiwo',
  'onebis_content',
  'docs/plans',
  '主仓',
  'onebis品牌与传播',
  'onebis中文文案规范',
  'onebis界面文案规范',
  'onebis宣传梳理',
  'onebis公开仓库实现约定',
  'onebis独立仓库与Submodule流程',
]
const privateReleaseTokens = ['CSC_LINK', 'CSC_KEY_PASSWORD', 'APPLE_API_KEY_P8', 'APPLE_API_KEY_ID', 'APPLE_API_ISSUER', 'Trusted Publisher']
const markdownLink = /\[[^\]]*\]\(([^)\s]+)\)/g

function markdownFiles(dir: string): string[] {
  const found: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (skippedDirs.has(entry.name)) continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) found.push(...markdownFiles(full))
    else if (entry.name.endsWith('.md')) found.push(full)
  }
  return found
}

function linkTargets(text: string): string[] {
  return [...text.matchAll(markdownLink)].map((match) => match[1])
}

function headingAnchors(text: string): Set<string> {
  const anchors = new Set<string>()
  for (const line of text.split('\n')) {
    const heading = line.match(/^#{1,6}\s+(.+?)\s*#*\s*$/)?.[1]
    if (!heading) continue
    const slug = heading
      .toLowerCase()
      .replace(/`([^`]+)`/g, '$1')
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .replace(/\s+/g, '-')
    anchors.add(slug)
  }
  return anchors
}

const markdownDocs = markdownFiles(studioRoot).map((file) => ({
  file,
  rel: path.relative(studioRoot, file),
  text: readFileSync(file, 'utf8'),
}))

test('onebis 品牌名在公开文档、源码、脚本与路径中统一为小写', () => {
  const ignored = new Set([...skippedDirs, '.onebis', 'weights', 'runtime', 'runtime-fake', 'coverage', 'playwright-report'])
  ignored.delete('assets')
  const textFile = /\.(md|txt|json|ya?ml|ts|tsx|mjs|cjs|js|css|html|sh|py|toml|plist|xml)$/
  const wrongBrand = 'One' + 'bis'
  const hits: string[] = []
  const visit = (full: string, rel: string) => {
    const info = statSync(full, { throwIfNoEntry: false })
    if (!info) return
    if (rel.split(path.sep).includes(wrongBrand)) hits.push(`${rel}: 路径`)
    if (info.isDirectory()) {
      if (ignored.has(path.basename(full)) || rel.startsWith('.tmp')) return
      for (const entry of readdirSync(full)) visit(path.join(full, entry), path.join(rel, entry))
    } else if (textFile.test(full) && readFileSync(full, 'utf8').includes(wrongBrand)) {
      hits.push(`${rel}: 内容`)
    }
  }
  for (const entry of readdirSync(studioRoot)) visit(path.join(studioRoot, entry), entry)
  expect(hits).toEqual([])
})

test('onebis 说明不指向包外的仓库路径', () => {
  const leaks: string[] = []
  for (const { file, rel, text } of markdownDocs) {
    for (const target of linkTargets(text)) {
      const filePart = target.split('#')[0]
      if (!filePart || target.startsWith('#') || /^https?:\/\//.test(target) || target.startsWith('mailto:')) continue
      const resolved = path.resolve(path.dirname(file), filePart)
      const inside = resolved === studioRoot || resolved.startsWith(studioRoot + path.sep)
      if (!inside) leaks.push(`${rel}: ${target} 指向包外`)
      else if (!existsSync(resolved)) leaks.push(`${rel}: ${target} 不存在`)
    }
  }
  expect(leaks).toEqual([])
})

test('onebis 文档的本地 Markdown 锚点能够解析到现有标题', () => {
  const headings = new Map(markdownDocs.map(({ file, text }) => [path.normalize(file), headingAnchors(text)]))

  const broken: string[] = []
  for (const { file, rel, text } of markdownDocs) {
    for (const target of linkTargets(text)) {
      if (!target || /^https?:\/\//.test(target) || target.startsWith('mailto:')) continue
      const [filePart = '', anchor] = target.split('#')
      if (!anchor) continue
      const resolved = path.normalize(path.resolve(path.dirname(file), filePart || file))
      if (!headings.has(resolved)) continue
      if (!headings.get(resolved)?.has(decodeURIComponent(anchor))) {
        broken.push(`${rel}: ${target}`)
      }
    }
  }
  expect(broken).toEqual([])
})

test('onebis 公开文档不包含内部设计、主仓路径或私有发布流程', () => {
  const hits: string[] = []
  for (const { rel, text } of markdownDocs) {
    for (const token of [...repoBoundaryTokens, ...privateReleaseTokens]) {
      if (text.includes(token)) hits.push(`${rel}: ${token}`)
    }
  }
  expect(hits).toEqual([])
})

test('公开说明不写入内部设计稿、复测记录和实现参数', () => {
  const internalProcessTokens = ['混元 4.1', '测试 onebis', '真机留档', '真机截图', '设计稿', '原型定稿', 'device-2026', '/api/ai-draft', 'item.updated', 'SSE']
  const hits: string[] = []
  for (const { rel, text } of markdownDocs) {
    if (rel === 'CONTRIBUTING.md' || rel.startsWith(`.github${path.sep}`)) continue
    for (const token of internalProcessTokens) {
      if (text.includes(token)) hits.push(`${rel}: ${token}`)
    }
  }
  expect(hits).toEqual([])
  const handbook = markdownDocs.find(({ rel }) => rel === path.join('docs', '稿件台.md'))
  expect(handbook).toBeTruthy()
  expect(handbook?.text).not.toMatch(/\d+\s*(像素|px|dp)\b|--[a-z]+-[a-z-]+|web\/src\/|tests\/e2e/)
})

test('onebis 源码与脚本不引用主仓路径或内部文档', () => {
  const sourceDirs = ['src', 'web', 'electron', 'scripts', 'bin']
  const hits: string[] = []
  const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (skippedDirs.has(entry.name)) return []
    const full = path.join(dir, entry.name)
    return entry.isDirectory() ? walk(full) : /\.(ts|tsx|mjs|cjs|js|css|html)$/.test(entry.name) ? [full] : []
  })
  for (const dir of sourceDirs) {
    for (const file of walk(path.join(studioRoot, dir))) {
      const text = readFileSync(file, 'utf8')
      const rel = path.relative(studioRoot, file)
      for (const token of repoBoundaryTokens) {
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

test('仓库根目录只保留清单内的文件与目录', () => {
  const tracked = execFileSync('git', ['ls-files', '-z'], { cwd: studioRoot, encoding: 'utf8' })
    .split('\0')
    .filter(Boolean)
  const roots = [...new Set(tracked.map((file) => file.split('/')[0]))].sort()
  expect(roots).toEqual([
    '.betterleaks.toml',
    '.gitattributes',
    '.github',
    '.gitignore',
    '.npmrc',
    '.nvmrc',
    'assets',
    'bin',
    'CHANGELOG.md',
    'CODE_OF_CONDUCT.md',
    'CONTRIBUTING.md',
    'dependency-cruiser.config.mjs',
    'docs',
    'electron',
    'electron-builder.yml',
    'eslint.config.js',
    'examples',
    'knip.json',
    'lefthook.yml',
    'LICENSE',
    'llms.txt',
    'local-llm',
    'NOTICE',
    'package-lock.json',
    'package.json',
    'playwright.config.ts',
    'README.en.md',
    'README.md',
    'requirements-dev.txt',
    'scripts',
    'SECURITY.md',
    'SPONSORS.md',
    'src',
    'tests',
    'THIRD_PARTY_NOTICES.md',
    'tsconfig.base.json',
    'tsconfig.depcruise.json',
    'tsconfig.json',
    'tsconfig.mcp.json',
    'vitest.config.ts',
    'web',
  ].sort())
})

test('代码许可证统一为 FSL-1.1-ALv2，LICENSE、清单与公开文档一致', () => {
  const read = (rel: string) => readFileSync(path.join(studioRoot, rel), 'utf8')
  const license = read('LICENSE')
  expect(license).toContain('# Functional Source License, Version 1.1, ALv2 Future License')
  expect(license).toContain('FSL-1.1-ALv2')
  expect(license).toContain('## Grant of Future License')
  expect(license).toContain('Copyright 2026 赤峰松山区帷幄信息技术工作室')
  expect((JSON.parse(read('package.json')) as { license?: string }).license).toBe('FSL-1.1-ALv2')
  expect((JSON.parse(read('package-lock.json')) as { packages: Record<string, { license?: string }> }).packages['']?.license).toBe('FSL-1.1-ALv2')
  for (const readme of ['README.md', 'README.en.md']) {
    expect(read(readme)).toContain('license-FSL--1.1--ALv2')
    expect(read(readme)).toContain('[FSL-1.1-ALv2](./LICENSE)')
    expect(read(readme)).not.toContain('license-Apache--2.0')
  }
  expect(read('NOTICE')).toContain('FSL-1.1-ALv2')
  expect(read('CONTRIBUTING.md')).toContain('[FSL-1.1-ALv2](LICENSE)')
  expect(read('examples/README.md')).toContain('[FSL-1.1-ALv2](../LICENSE)')
})
