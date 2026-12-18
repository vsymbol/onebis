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

const retrySleep = new Int32Array(new SharedArrayBuffer(4))

function removeItemRoot(root: string): void {
  // 页面关闭后，已接收的保存仍可能与删除交错；固定间隔重试，总等待上限 10 秒。
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      rmSync(root, { recursive: true, force: true })
      return
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code
      if (code === 'ENOENT') return
      if (!['EBUSY', 'ENOTEMPTY', 'EPERM'].includes(code ?? '') || attempt === 99) throw error
      Atomics.wait(retrySleep, 0, 0, 100)
    }
  }
}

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
    cleanup: () => removeItemRoot(root),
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
