#!/usr/bin/env node
/**
 * 防回潮守卫：内容根相对路径只允许出现在 src/paths.ts。
 * 内容与代码分离后，引擎运行时代码一律从 paths.ts 的常量取内容路径；
 * 直接写死 `wechat/...`、`platforms/...` 这类字面量会让内容包搬不动。
 * 扫描生产代码（src、web/src、scripts），测试与治理工具不在此列。
 */
import { readFileSync, readdirSync, statSync } from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..')
const SCOPES = ['src', 'web/src', 'scripts']
// 只拦「内容根一级目录 + / + 后续路径」的完整路径字面量；裸产线名（'xiaohongshu' 这类键）不算。
const CONTENT_SEGMENTS = ['wechat', 'xiaohongshu', 'zhihu', 'sspai', 'v2ex', 'juejin', 'appinn', 'jike', 'x', 'library', 'platforms', 'brand']
const PATTERN = new RegExp(
  `(['"])((?:${CONTENT_SEGMENTS.join('|')})/[^'"\\n]+)\\1`,
  'g',
)
const SELF = 'scripts/check-content-paths.mjs'

function* walk(dir) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) yield* walk(full)
    else if (/\.(ts|tsx|mjs)$/.test(entry.name)) yield full
  }
}

const hits = []
for (const scope of SCOPES) {
  for (const file of walk(path.join(ROOT, scope))) {
    const rel = path.relative(ROOT, file).split(path.sep).join('/')
    if (rel === 'src/paths.ts' || rel === SELF) continue
    const lines = readFileSync(file, 'utf8').split('\n')
    lines.forEach((line, i) => {
      if (/^\s*(\/\/|\*|\/\*)/.test(line)) return
      for (const m of line.matchAll(PATTERN)) {
        hits.push(`${rel}:${i + 1}  ${m[2]}`)
      }
    })
  }
}

if (hits.length) {
  console.error(`以下内容路径没有通过 src/paths.ts 统一配置（共 ${hits.length} 处），请改为从 src/paths.ts 引入：`)
  for (const hit of hits) console.error('  ' + hit)
  process.exit(1)
}
console.log('内容路径检查通过：src/paths.ts 之外没有写死的内容相对路径。')
