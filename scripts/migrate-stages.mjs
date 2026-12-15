#!/usr/bin/env node
/**
 * 把条目收成三阶段目录：content.json、notes/、review/、新的 item.json。
 * 默认只打印。传入 --apply 才写盘，并先备份 item.json、stages/ 和根部 review.md。
 * 用法：node scripts/migrate-stages.mjs <内容根> [--apply]
 */
import { copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { fileURLToPath } from 'node:url'

const CONTENT_TYPE = {
  wechat: 'article',
  xiaohongshu: 'note',
  'wechat-pic': 'note',
  x: 'post',
  jike: 'post',
  zhihu: 'answer',
  sspai: 'article',
  v2ex: 'article',
  juejin: 'article',
  appinn: 'article',
  douyin: 'film',
  'wechat-channels': 'film',
}

const STAGE_FROM_STATUS = { draft: 'draft', approved: 'review', shipped: 'published' }

function shipDate(ship) {
  if (!ship || typeof ship !== 'object') return null
  for (const entry of Object.values(ship)) {
    if (entry && typeof entry.publishedAt === 'string' && entry.publishedAt) return entry.publishedAt
  }
  return null
}

function listFiles(dir) {
  if (!existsSync(dir)) return []
  const found = []
  for (const name of readdirSync(dir)) {
    if (name.includes('.prev')) continue
    const abs = path.join(dir, name)
    const stat = statSync(abs)
    if (stat.isDirectory()) found.push(...listFiles(abs))
    else found.push(abs)
  }
  return found
}

function nextMeta(channel, id, current, contentPath) {
  const status = typeof current.status === 'string' ? current.status : ''
  const stage = STAGE_FROM_STATUS[current.stage] ?? STAGE_FROM_STATUS[status] ?? (['draft', 'review', 'published'].includes(current.stage) ? current.stage : 'draft')
  const emptyBody = `${JSON.stringify({ id, title: '', blocks: [] })}\n`
  const revision = typeof current.revision === 'string' && current.revision
    ? current.revision
    : createHash('sha256').update(existsSync(contentPath) ? readFileSync(contentPath) : emptyBody).digest('hex').slice(0, 16)
  const published = stage === 'published'
  const publishedAt = current.publishedAt || (published ? shipDate(current.ship) || new Date().toISOString().slice(0, 10) : null)
  const publishedRevision = current.publishedRevision || (published ? revision : null)
  return {
    channel,
    id,
    title: current.title ?? '',
    contentKind: current.contentKind === 'image' || current.contentKind === 'video' ? current.contentKind : 'text',
    contentType: current.contentType || CONTENT_TYPE[channel] || 'article',
    stage,
    revision,
    publishedRevision: publishedRevision || null,
    publishedAt: publishedAt || null,
    ship: current.ship ?? {},
    updatedAt: current.updatedAt || new Date().toISOString(),
  }
}

function itemActions(root, channel, id) {
  const dir = path.join(root, channel, 'items', id)
  const actions = []
  const content = path.join(dir, 'content.json')
  const draft = path.join(dir, 'stages', '02-成文', 'draft.json')
  const snapshot = path.join(dir, 'notes', 'draft.snapshot.json')
  if (!existsSync(content) && existsSync(draft)) actions.push({ kind: 'copy', from: draft, to: content })
  if (existsSync(content) && existsSync(draft) && !existsSync(snapshot)) actions.push({ kind: 'copy', from: draft, to: snapshot })
  for (const file of listFiles(path.join(dir, 'stages'))) {
    if (!file.endsWith('.md')) continue
    const target = path.join(dir, 'notes', path.basename(file))
    if (!existsSync(target)) actions.push({ kind: 'copy', from: file, to: target })
  }
  const review = path.join(dir, 'review.md')
  const reviewTarget = path.join(dir, 'review', 'review.md')
  if (existsSync(review) && !existsSync(reviewTarget)) actions.push({ kind: 'copy', from: review, to: reviewTarget })
  if (!existsSync(content) && !actions.some((action) => action.to === content)) {
    actions.push({ kind: 'empty', to: content, id })
  }
  const metaPath = path.join(dir, 'item.json')
  const current = existsSync(metaPath) ? JSON.parse(readFileSync(metaPath, 'utf8')) : {}
  const contentPath = existsSync(content) ? content : draft
  if (existsSync(contentPath) || actions.some((action) => action.to === content)) {
    actions.push({ kind: 'meta', file: metaPath, meta: nextMeta(channel, id, current, existsSync(contentPath) ? contentPath : content) })
  }
  if (existsSync(path.join(dir, 'stages'))) actions.push({ kind: 'remove', target: path.join(dir, 'stages') })
  if (existsSync(review)) actions.push({ kind: 'remove', target: review })
  return actions
}

function needsWork(actions, metaPath) {
  if (actions.some((action) => action.kind !== 'meta')) return true
  if (!existsSync(metaPath)) return true
  const current = JSON.parse(readFileSync(metaPath, 'utf8'))
  return 'status' in current || 'pipelineStage' in current || !current.contentType || !('publishedRevision' in current)
}

export function migrateRoot(root, apply) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-')
  const backupRoot = path.join(root, '.onebis', 'migration-backup', stamp)
  const lines = []
  for (const channel of readdirSync(root)) {
    if (channel.startsWith('.') || channel === 'node_modules') continue
    const items = path.join(root, channel, 'items')
    if (!existsSync(items)) continue
    for (const id of readdirSync(items)) {
      if (id.includes('.prev') || !statSync(path.join(items, id)).isDirectory()) continue
      const dir = path.join(items, id)
      const actions = itemActions(root, channel, id)
      if (!needsWork(actions, path.join(dir, 'item.json'))) {
        lines.push(`跳过 ${channel}/${id}：已经是三阶段目录`)
        continue
      }
      lines.push(`${apply ? '写入' : '将处理'} ${channel}/${id}`)
      if (apply) {
        const backup = path.join(backupRoot, channel, id)
        mkdirSync(backup, { recursive: true })
        const meta = path.join(dir, 'item.json')
        if (existsSync(meta)) copyFileSync(meta, path.join(backup, 'item.json'))
        if (existsSync(path.join(dir, 'stages'))) cpSync(path.join(dir, 'stages'), path.join(backup, 'stages'), { recursive: true })
        if (existsSync(path.join(dir, 'review.md'))) copyFileSync(path.join(dir, 'review.md'), path.join(backup, 'review.md'))
      }
      for (const action of actions) {
        if (action.kind === 'copy') {
          lines.push(`  复制 ${path.relative(dir, action.from)} -> ${path.relative(dir, action.to)}`)
          if (apply) {
            mkdirSync(path.dirname(action.to), { recursive: true })
            copyFileSync(action.from, action.to)
          }
        } else if (action.kind === 'empty') {
          lines.push('  新建空 content.json')
          if (apply) {
            writeFileSync(action.to, `${JSON.stringify({ id: action.id, title: '', blocks: [] })}\n`)
          }
        } else if (action.kind === 'meta') {
          lines.push(`  更新 item.json stage=${action.meta.stage} contentType=${action.meta.contentType}`)
          if (apply) writeFileSync(action.file, `${JSON.stringify(action.meta, null, 2)}\n`)
        } else if (action.kind === 'remove') {
          lines.push(`  删除 ${path.relative(dir, action.target)}`)
          if (apply) rmSync(action.target, { recursive: true, force: true })
        }
      }
    }
  }
  return lines
}

const invoked = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
if (invoked) {
  const args = process.argv.slice(2).filter((arg) => arg !== '--apply' && arg !== '--dry-run')
  const root = path.resolve(args[0] ?? '')
  if (!root || !existsSync(root)) {
    console.error('用法：node scripts/migrate-stages.mjs <内容根> [--apply]')
    process.exit(1)
  }
  const lines = migrateRoot(root, process.argv.includes('--apply'))
  for (const line of lines) console.log(line)
}
