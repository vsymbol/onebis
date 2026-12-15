import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { installDeskFetch } from './deskFetch.ts'

// 示例稿件的日期与预览格式按中国时区断言；CI 默认是 UTC，固定到与开发环境一致。
process.env.TZ = 'Asia/Shanghai'

// 把内容根复制到临时目录、设 STUDIO_CONTENT_ROOT、退出时清理：
// 治理测试绝不能触碰真实内容。这里不能 import src/paths.ts——setup 先于测试文件
// 求值，会让 paths.ts 的常量在 env 写入前缓存，测试文件拿到真实根。
// 复制源固定为包内 examples/，不读取外部 STUDIO_CONTENT_ROOT。
const studio = path.resolve(import.meta.dirname, '..')
const source = path.resolve(studio, 'examples')
const root = mkdtempSync(path.join(tmpdir(), 'onebis-studio-'))

function copyTree(name: string) {
  const from = path.join(source, name)
  const to = path.join(root, name)
  try {
    execFileSync('cp', ['-cR', from, to], { stdio: 'ignore' })
  } catch {
    cpSync(from, to, { recursive: true })
  }
}

for (const name of ['skills', 'wechat', 'xiaohongshu', 'x', 'weibo', 'threads', 'bluesky', 'mastodon', 'zhihu', 'sspai', 'v2ex', 'juejin', 'appinn', 'jike', 'social-posts', 'douyin']) {
  if (existsSync(path.join(source, name))) copyTree(name)
}
// 示例目录把阵容和形象放在 brand/；没有该目录的内容根跳过。
if (existsSync(path.join(source, 'brand'))) copyTree('brand')

const articles = path.join(root, 'wechat/items')
for (const name of readdirSync(articles)) {
  if (name.startsWith('_studio-')) {
    rmSync(path.join(articles, name), { recursive: true, force: true })
  }
}

process.env.STUDIO_CONTENT_ROOT = root
process.env.ONEBIS_DESK_TOKEN = 'onebis-unit-desk-token'
process.env.ONEBIS_MCP_TOKEN = 'onebis-unit-mcp-token'
installDeskFetch(process.env.ONEBIS_DESK_TOKEN)
process.on('exit', () => {
  rmSync(root, { recursive: true, force: true })
})
