#!/usr/bin/env node
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'

const root = path.resolve(import.meta.dirname, '..')
const require = createRequire(import.meta.url)
const tsc = require.resolve('typescript/lib/tsc.js')

// 只清理 TypeScript 服务端产物，保留 Vite 的 dist/web。
const dist = path.join(root, 'dist')
mkdirSync(dist, { recursive: true })
for (const entry of readdirSync(dist)) {
  if (entry === 'web') continue
  rmSync(path.join(dist, entry), { recursive: true, force: true, maxRetries: 5 })
}

const compiled = spawnSync(process.execPath, [tsc, '-p', 'tsconfig.mcp.json'], {
  cwd: root,
  stdio: 'inherit',
})
if (compiled.status !== 0) process.exit(compiled.status ?? 1)

mkdirSync(path.join(root, 'dist/llm'), { recursive: true })
cpSync(path.join(root, 'src/llm/writer.md'), path.join(root, 'dist/llm/writer.md'))
if (!existsSync(path.join(dist, 'web/index.html'))) {
  console.error('缺少 dist/web/index.html，请先运行 npm run web:build')
  process.exit(1)
}
