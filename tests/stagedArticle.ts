import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { contentRevision } from '../src/core/itemStore.ts'
import { ARTICLES_DIR } from '../src/paths.ts'

function itemRoot(sourcePath: string): string {
  return path.dirname(sourcePath)
}

function writeMeta(root: string, id: string, contentPath: string): void {
  writeFileSync(
    path.join(root, 'item.json'),
    `${JSON.stringify({
      channel: 'wechat',
      id,
      title: 'Origin 测试稿',
      contentKind: 'text',
      contentType: 'article',
      stage: 'draft',
      revision: contentRevision(contentPath),
      publishedRevision: null,
      publishedAt: null,
      ship: {},
      updatedAt: '2026-11-27T00:00:00.000Z',
    })}\n`,
  )
}

const CONTENT = (articleId: string) =>
  `{"id":"${articleId}","title":"Origin 测试稿","cover":{"art":"cover.png"},"blocks":[{"type":"paragraph","text":"一段可核对的测试内容。"}]}\n`

export function createStagedArticle(id: string, options: { coverExists?: boolean } = {}): { id: string; sourcePath: string; cleanup: () => void } {
  const root = mkdtempSync(path.join(ARTICLES_DIR, `${id}-`))
  const articleId = path.basename(root)
  const sourcePath = path.join(root, 'content.json')
  mkdirSync(path.join(root, 'assets'), { recursive: true })
  if (options.coverExists !== false) writeFileSync(path.join(root, 'assets', 'cover.png'), Buffer.from('cover'))
  writeFileSync(sourcePath, CONTENT(articleId))
  writeMeta(root, articleId, sourcePath)
  return {
    id: articleId,
    sourcePath,
    // 用例结束时自动保存可能仍在释放锁；给临时目录删除留出重试，避免与锁文件瞬时重建竞争。
    cleanup: () => rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }),
  }
}

export function fillArticleNotes(articleId: string, sourcePath: string): void {
  const root = itemRoot(sourcePath)
  const notes = path.join(root, 'notes')
  mkdirSync(notes, { recursive: true })
  writeFileSync(path.join(notes, 'brief.md'), '# 题目\n\n合成命题。\n\n## 中心问题\n\n合成中心问题。\n')
  writeFileSync(
    path.join(notes, 'evidence.md'),
    '# 证据\n\n## E-01 合成证据\n\n- 支撑的关键事实：合成事实。\n- 出处：合成出处。\n- 摘录内容：合成要点。\n',
  )
  writeFileSync(sourcePath, CONTENT(articleId))
  writeMeta(root, articleId, sourcePath)
  mkdirSync(path.join(root, 'review'), { recursive: true })
  writeFileSync(path.join(root, 'review', 'review.md'), '# 审校结论\n\n- 结论：可交作者。\n')
}
