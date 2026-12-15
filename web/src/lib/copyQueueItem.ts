import { esc, renderMarkdownBlocks, renderZhihuBlocks, type Block } from '../../../src/core/blocks.ts'
import { formatTopicList } from '../../../src/core/platformContent.ts'
import { formatXhsTopics } from '../../../src/core/xhsTopics.ts'
import type { PostSegment } from '../../../src/core/postSegments.ts'
import { composeWebPublishText, metaOf, type PublishMetaShot } from './publishMeta.ts'
import type { Readiness } from '../../../src/core/exportGate.ts'
import { exportBlockMessage } from '../../../src/core/exportHold.ts'
import { BLOCK_LINES, blockCopiesMarkdown, type BlockLine } from '../../../src/core/ship.ts'
import { apiText } from '../../../src/locale/apiCopy.ts'
import { noteCopied } from './events.tsx'
import { copyHtml, copyText, plainFromHtml } from './shipPng.ts'
import { loadArticle, type QueueItem } from './http.ts'
import { getLocale } from './locale.tsx'

async function readJson<T>(path: string): Promise<T> {
  const response = await fetch(path)
  if (!response.ok) throw new Error(apiText(getLocale(), 'articleUnavailable'))
  return response.json() as Promise<T>
}

function refuse(readiness: Readiness) {
  if (readiness.exportReady) return
  throw new Error(exportBlockMessage(readiness, getLocale()))
}

async function copyWechat(id: string) {
  const doc = await loadArticle(id)
  refuse(doc.readiness)
  if (!doc.pasteHtml) throw new Error(apiText(getLocale(), 'exportBlocked'))
  await copyHtml(doc.pasteHtml, plainFromHtml(doc.pasteHtml))
}

async function copyOutbox(line: string, id: string) {
  const doc = await readJson<{
    title: string
    body: string
    segments?: PostSegment[]
    topics?: string[]
    readiness: Readiness
  } & Partial<PublishMetaShot>>(`/api/${line}/${encodeURIComponent(id)}`)
  refuse(doc.readiness)
  const text = composeWebPublishText({
    line,
    title: doc.title,
    body: doc.body,
    segments: line === 'jike' ? doc.segments : undefined,
    topics: doc.topics,
    meta: metaOf(doc),
    formatTopics: formatXhsTopics,
  })
  await copyText(text)
}

/** 结构块产线的正文真源是 Block[]。知乎复制语义 HTML，其余长文复制 Markdown。 */
async function copyBlocks(prefix: string, id: string, line: BlockLine) {
  const doc = await readJson<{ title: string; blocks: Block[]; readiness: Readiness } & Partial<PublishMetaShot>>(`${prefix}/${encodeURIComponent(id)}`)
  refuse(doc.readiness)
  if (blockCopiesMarkdown(line)) {
    const text = composeWebPublishText({
      line,
      title: doc.title,
      body: renderMarkdownBlocks(doc.blocks),
      meta: metaOf(doc),
    })
    await copyText(text)
    return
  }
  const html = `<h2>${esc(doc.title)}</h2>\n${renderZhihuBlocks(doc.blocks)}`
  if (!html.trim()) throw new Error(apiText(getLocale(), 'bodyEmpty'))
  await copyHtml(html, plainFromHtml(html))
}

async function copyFilm(line: 'douyin' | 'wechat-channels', id: string) {
  const doc = await readJson<{
    title: string
    caption: string
    topics?: string[]
    location?: string
    readiness: Readiness
  }>(`/api/${line}/${encodeURIComponent(id)}`)
  refuse(doc.readiness)
  const text = composeWebPublishText({ line, title: doc.title, body: doc.caption, topics: doc.topics, meta: { location: doc.location }, formatTopics: formatTopicList })
  await copyText(text, apiText(getLocale(), 'filmEmpty'))
}

export async function copyQueueItem(item: QueueItem): Promise<void> {
  if (item.collection === 'wechat.articles') await copyWechat(item.id)
  else if (item.collection === 'xiaohongshu.notes') await copyOutbox('xiaohongshu', item.id)
  else if (item.collection === 'wechat-pic.notes') await copyOutbox('wechat-pic', item.id)
  else if (item.collection === 'jike.posts') await copyOutbox('jike', item.id)
  else if (item.collection.endsWith('.posts')) await copyOutbox(item.collection.split('.')[0] ?? '', item.id)
  else {
    const blockLine = BLOCK_LINES.find((line) => item.collection === `${line}.articles`)
    if (blockLine) await copyBlocks(`/api/${blockLine}`, item.id, blockLine)
    else if (item.collection === 'douyin.films') await copyFilm('douyin', item.id)
    else if (item.collection === 'wechat-channels.films') await copyFilm('wechat-channels', item.id)
    else throw new Error(apiText(getLocale(), 'todayCannotCopy'))
  }
  noteCopied(item.collection.split('.')[0] ?? '', item.id)
}
