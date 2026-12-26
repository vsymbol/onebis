import { existsSync, readFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createDefaultItem } from '../channels/service.ts'
import { getAdapter } from '../channels/registry.ts'
import { updatedAtOf } from '../channels/view.ts'
import { untitledDocumentTitle } from '../core/documentTitle.ts'
import { readArticles, type Article } from '../core/article.ts'
import { blocksText } from '../core/blocks.ts'
import { isArtifactKind, listArtifacts, readArtifact, writeArtifact } from '../core/artifacts.ts'
import { clearActivity, readActivityPage } from '../core/activity.ts'
import { emitItemWrite, emitStageChange, emitStudioEvent, markRevisionEmitted } from '../core/events.ts'
import { changedFields } from '../core/patchFields.ts'
import { itemDir, removeItemDirectory } from '../core/itemStore.ts'
import {
  articleListItem,
  docPayload,
  loadWechatArticle,
  saveWechatArticle,
  setWechatStage,
  wechatReadiness,
  type ArticlePatch,
} from '../core/wechatArticle.ts'
import {
  browseDirectory,
  checkContentRoot,
  PACKAGE_VERSION,
  readSettings,
  writeSettings,
  type SettingsPayload,
} from '../config.ts'
import { defaultPlatformRail, isPlatformRail } from '../core/manuscript.ts'
import {
  CONTENT_ROOT,
  ARTICLES_DIR,
  platformProfileFile,
} from '../paths.ts'
import { platformAvatarUrl } from '../core/avatar.ts'
import { isVideoLine, VIDEO_LINES, type VideoLine } from '../core/kindBase.ts'
import { isPublishedBehind, isStage, type Stage } from '../core/status.ts'
import { nowDay } from '../core/topic.ts'
import { readFilms, readFilm, saveFilm, setFilmStage, type Film } from '../lines/film.ts'
import { saveOutboxItem, setOutboxStage, type OutboxPatch } from '../core/saveOutbox.ts'
import {
  LINE_OUTLETS,
  manuscriptApiOfLine,
  statsDue,
  type Ship,
  type ShipOutlet,
  type StudioLine,
} from '../core/ship.ts'
import { loadPlatformKit, savePlatformPyramid } from '../core/platformKit.ts'
import { normalizePyramidLayers } from '../core/pyramid.ts'
import { isSkillAgentId, readSkillFile, setSkillAgentLink, setSkillEnabled, skillsOverview } from '../core/skills.ts'
import {
  isBlockItem,
  parseOutbox,
  readOutbox,
  OUTBOX_LINES,
  outboxDirectory,
  type OutboxItem,
  type OutboxLine,
} from '../core/outbox.ts'
import { resolveExistingMediaAsset } from '../core/mediaAssets.ts'
import { revealFile } from '../core/revealFile.ts'
import { json, requestPath, type ApiRequest, type ApiResult } from '../http.ts'
import { apiText, type ApiMessageKey } from '../locale/apiCopy.ts'
import type { StudioLocale } from '../locale.ts'
import { isLockBusy, withFileLock } from '../core/fileLock.ts'

function fail(status: number, key: ApiMessageKey, locale: StudioLocale): ApiResult {
  return json(status, { error: apiText(locale, key) })
}

function removePiece(channel: string, id: string, locale: StudioLocale): ApiResult {
  if (channel === 'wechat' && id === 'fixture') return fail(403, 'fixtureWrite', locale)
  if (!(channel in LINE_OUTLETS) || !existsSync(itemDir(channel, id))) return json(404, { error: 'Not Found' })
  try {
    removeItemDirectory(channel, id)
    clearActivity(channel, id)
  } catch (err) {
    return json(400, { error: err instanceof Error ? err.message : apiText(locale, 'deleteFailed') })
  }
  emitStudioEvent({ type: 'item.deleted', channel, id, source: 'desk' })
  return json(200, { ok: true })
}

function articles() {
  return readArticles(ARTICLES_DIR)
}

type ShippedSource = { stage: Stage; ship: Partial<Ship>; publishedAt: string | null }

function shippedRow<T extends ShippedSource>(item: T, queue: ReturnType<typeof queueItem>, today: string) {
  const outlets = item.publishedAt
    ? (Object.entries(item.ship) as [ShipOutlet, Ship[ShipOutlet]][])
        .filter(([, entry]) => entry != null)
        .map(([outlet, entry]) => ({ outlet, ...entry }))
    : []
  const due = statsDue(item.ship, item.publishedAt, today)
  return { ...queue, outlets, statsDue: due, nextAction: due.length > 0 ? ('stats' as const) : ('none' as const) }
}

function queueMeta(sourcePath: string, stage: Stage) {
  return {
    stage,
    updatedAt: updatedAtOf(sourcePath),
    nextAction: stage === 'review' ? ('copy' as const) : ('write' as const),
  }
}

function queueIdentity(item: { contentType: string; stage: Stage; revision: string; publishedRevision: string | null }) {
  return {
    contentType: item.contentType,
    publishedBehind: isPublishedBehind(item.stage, item.revision, item.publishedRevision),
  }
}

function queueItem(a: Article) {
  return {
    collection: 'wechat.articles',
    id: a.id,
    title: a.title,
    href: `/wechat/articles/${a.id}`,
    publishedAt: a.publishedAt,
    ...queueIdentity(a),
    ...queueMeta(a.sourcePath, a.stage),
  }
}


const OUTBOX_PLACE: Record<OutboxLine, { collection: string; dir: 'notes' | 'posts' | 'articles' }> = {
  xiaohongshu: { collection: 'xiaohongshu.notes', dir: 'notes' },
  'wechat-pic': { collection: 'wechat-pic.notes', dir: 'notes' },
  x: { collection: 'x.posts', dir: 'posts' },
  weibo: { collection: 'weibo.posts', dir: 'posts' },
  threads: { collection: 'threads.posts', dir: 'posts' },
  bluesky: { collection: 'bluesky.posts', dir: 'posts' },
  mastodon: { collection: 'mastodon.posts', dir: 'posts' },
  zhihu: { collection: 'zhihu.articles', dir: 'articles' },
  sspai: { collection: 'sspai.articles', dir: 'articles' },
  v2ex: { collection: 'v2ex.articles', dir: 'articles' },
  juejin: { collection: 'juejin.articles', dir: 'articles' },
  appinn: { collection: 'appinn.articles', dir: 'articles' },
  jike: { collection: 'jike.posts', dir: 'posts' },
}

function outboxHref(item: OutboxItem): string {
  const place = OUTBOX_PLACE[item.line]
  return `/${item.line}/${place.dir}/${item.id}`
}

function outboxCollection(item: OutboxItem): string {
  return OUTBOX_PLACE[item.line].collection
}

function outboxQueueItem(item: OutboxItem) {
  return {
    collection: outboxCollection(item),
    id: item.id,
    title: item.title,
    href: outboxHref(item),
    publishedAt: item.publishedAt,
    ...queueIdentity(item),
    ...queueMeta(item.sourcePath, item.stage),
  }
}

function filmQueueItem(film: Film) {
  return {
    collection: `${film.line}.films`,
    id: film.id,
    title: film.title,
    href: `/${film.line}/films/${film.id}`,
    publishedAt: film.publishedAt,
    ...queueIdentity(film),
    ...queueMeta(film.sourcePath, film.stage),
  }
}

type SearchField = 'title' | 'digest' | 'body'
type SearchHit = { field: SearchField; snippet: string }

function searchSnippet(text: string, needle: string): string | null {
  const flat = text.replace(/\s+/g, ' ').trim()
  const at = flat.toLowerCase().indexOf(needle.toLowerCase())
  if (at < 0) return null
  const start = Math.max(0, at - 42)
  const end = Math.min(flat.length, at + needle.length + 64)
  return `${start > 0 ? '…' : ''}${flat.slice(start, end)}${end < flat.length ? '…' : ''}`
}

function searchFields(fields: [SearchField, string][], needle: string): SearchHit[] {
  const hits: SearchHit[] = []
  for (const [field, text] of fields) {
    if (!text) continue
    let rest = text
    for (let count = 0; count < 3; count += 1) {
      const snippet = searchSnippet(rest, needle)
      if (!snippet) break
      hits.push({ field, snippet })
      const at = rest.replace(/\s+/g, ' ').toLowerCase().indexOf(needle.toLowerCase())
      if (at < 0) break
      rest = rest.replace(/\s+/g, ' ').slice(at + needle.length)
    }
  }
  return hits.slice(0, 6)
}

function searchAll(query: string) {
  const needle = query.trim()
  const items: { collection: string; id: string; title: string; href: string; hits: SearchHit[] }[] = []
  if (!needle) return { query: '', total: 0, items }
  for (const article of readArticles(ARTICLES_DIR).items) {
    const hits = searchFields(
      [
        ['title', article.title],
        ['digest', article.digest ?? ''],
        ['body', blocksText(article.blocks)],
      ],
      needle,
    )
    if (hits.length) {
      const row = queueItem(article)
      items.push({ collection: row.collection, id: row.id, title: row.title, href: row.href, hits })
    }
  }
  for (const line of OUTBOX_LINES) {
    for (const item of readOutbox(outboxDirectory(line), line).items) {
      const body = isBlockItem(item) ? blocksText(item.blocks) : [item.body, ...item.topics].filter(Boolean).join('\n')
      const hits = searchFields(
        [
          ['title', item.title],
          ['body', body],
        ],
        needle,
      )
      if (hits.length) {
        const row = outboxQueueItem(item)
        items.push({ collection: row.collection, id: row.id, title: row.title, href: row.href, hits })
      }
    }
  }
  for (const line of VIDEO_LINES) {
    for (const film of readFilms(line).items) {
      const body = [film.script, film.caption, ...film.shots.map((shot) => `${shot.action}\n${shot.voiceover}`)]
        .filter(Boolean)
        .join('\n')
      const hits = searchFields(
        [
          ['title', film.title],
          ['body', body],
        ],
        needle,
      )
      if (hits.length) {
        const row = filmQueueItem(film)
        items.push({ collection: row.collection, id: row.id, title: row.title, href: row.href, hits })
      }
    }
  }
  return { query: needle, total: items.reduce((sum, item) => sum + item.hits.length, 0), items }
}

function outboxListItem(item: OutboxItem) {
  const row = {
    id: item.id,
    title: item.title,
    stage: item.stage,
    publishedAt: item.publishedAt,
    revision: item.revision,
    ship: item.ship,
    updatedAt: updatedAtOf(item.sourcePath),
  }
  if (item.line === 'xiaohongshu' || item.line === 'wechat-pic') {
    return { ...row, kind: item.kind, work: item.work, sourceArticle: item.sourceArticle }
  }
  if (isBlockItem(item)) return row
  return { ...row, sourceArticle: item.sourceArticle }
}

function pipelineFields(channel: string, id: string) {
  const detail = getAdapter(channel)?.get(id)
  if (!detail) return null
  return {
    stage: detail.stage,
    contentType: detail.contentType,
    revision: detail.revision,
    publishedRevision: detail.publishedRevision,
    publishedBehind: detail.publishedBehind,
    readiness: detail.readiness,
    artifacts: detail.artifacts,
  }
}

function outboxDetail(item: OutboxItem) {
  const pipeline = pipelineFields(item.line, item.id)
  if (isBlockItem(item)) return { ...outboxListItem(item), blocks: item.blocks, generated: item.generated, node: item.node, category: item.category, tags: item.tags, summary: item.summary, coverFile: item.coverFile, coverNote: item.coverNote, declaration: item.declaration, websiteUrl: item.websiteUrl, price: item.price, ...pipeline }
  return { ...outboxListItem(item), body: item.body, segments: item.segments, images: item.images, imageNotes: item.imageNotes, topics: item.topics, node: item.node, category: item.category, tags: item.tags, summary: item.summary, coverFile: item.coverFile, coverNote: item.coverNote, declaration: item.declaration, websiteUrl: item.websiteUrl, price: item.price, generated: item.generated, ...pipeline }
}

function readJsonBody(raw: string, locale: StudioLocale): { ok: true; body: Record<string, unknown> } | { ok: false; result: ApiResult } {
  try {
    const body = JSON.parse(raw) as unknown
    if (!body || typeof body !== 'object' || Array.isArray(body)) return { ok: false, result: fail(400, 'jsonInvalid', locale) }
    return { ok: true, body: body as Record<string, unknown> }
  } catch {
    return { ok: false, result: fail(400, 'jsonInvalid', locale) }
  }
}

function expectedRevision(body: Record<string, unknown>): string {
  return typeof body.expectedRevision === 'string' ? body.expectedRevision : ''
}

function clientIdOf(body: Record<string, unknown>): string | undefined {
  return typeof body.clientId === 'string' ? body.clientId : undefined
}

function readinessOf(channel: string, id: string): boolean | null {
  return getAdapter(channel)?.get(id)?.readiness.exportReady ?? null
}

/** 桌面保存也发同一套事件：带实际字段，导出条件只在真变化时记一条。 */
function emitDeskWrite(
  channel: string,
  id: string,
  revision: string,
  changed: string[],
  clientId: string | undefined,
  beforeReady: boolean | null,
): void {
  emitItemWrite({
    channel,
    id,
    revision,
    changed,
    source: 'desk',
    clientId,
    beforeReady,
    afterReady: readinessOf(channel, id),
  })
}

function failWrite(result: { status: number; error: string; revision?: string }): ApiResult {
  return json(result.status, { error: result.error, ...(result.revision ? { revision: result.revision } : {}) })
}

function findOutbox(line: OutboxLine, id: string): OutboxItem | null {
  if (!/^[\w.-]+$/.test(id) || id === '.' || id === '..') return null
  const file = path.join(outboxDirectory(line), id, 'content.json')
  if (!existsSync(file)) return null
  try {
    return parseOutbox(readFileSync(file, 'utf8'), file, line, id)
  } catch (error) {
    const reason = error instanceof Error ? `：${error.message}` : ''
    throw new Error(`${line}/${id} 的稿件无法读取：${file}${reason}`, { cause: error })
  }
}

function patchOutbox(line: OutboxLine, id: string, rawBody: string, locale: StudioLocale = 'zh'): ApiResult {
  const parsed = readJsonBody(rawBody, locale)
  if (!parsed.ok) return parsed.result
  const revision = expectedRevision(parsed.body)
  if (!revision) return fail(400, 'revisionMissing', locale)
  const beforeReady = readinessOf(line, id)
  const result = saveOutboxItem(line, id, parsed.body as OutboxPatch, revision, locale)
  if (!result.ok) return failWrite(result)
  const clientId = clientIdOf(parsed.body)
  emitDeskWrite(line, id, result.item.revision, changedFields(parsed.body), clientId, beforeReady)
  return json(200, outboxDetail(result.item))
}

function handleOutboxApi(p: string, method: string, req: ApiRequest): ApiResult | null {
  const specs = OUTBOX_LINES.map((line) => ({ prefix: `/api/${line}`, line }))
  for (const spec of specs) {
    if (p !== spec.prefix && !p.startsWith(`${spec.prefix}/`)) continue
    if (p === spec.prefix && method === 'GET') {
      const { items, readErrors } = readOutbox(outboxDirectory(spec.line), spec.line)
      return json(200, { items: items.map(outboxListItem), readErrors })
    }
    if (p === `${spec.prefix}/standards` && method === 'GET') {
      return json(200, { files: loadPlatformKit(spec.line).standards })
    }
    const readiness = p.match(new RegExp(`^${spec.prefix}/([^/]+)/readiness$`))
    if (readiness && method === 'GET') {
      const id = decodeURIComponent(readiness[1] ?? '')
      const fields = findOutbox(spec.line, id) ? pipelineFields(spec.line, id) : null
      if (!fields) return json(404, { error: 'Not Found' })
      return json(200, fields.readiness)
    }
    const stageRoute = p.match(new RegExp(`^${spec.prefix}/([^/]+)/stage$`))
    if (stageRoute && method === 'POST') return changeStage(spec.line, decodeURIComponent(stageRoute[1] ?? ''), req.body ?? '', req.locale ?? 'zh')
    const artifact = p.match(new RegExp(`^${spec.prefix}/([^/]+)/artifacts(?:/([^/]+)(?:/([^/]+))?)?$`))
    if (artifact) return artifactRoute(spec.line, decodeURIComponent(artifact[1] ?? ''), artifact[2], artifact[3], method, req.body ?? '', req.locale ?? 'zh')
    const one = p.match(new RegExp(`^${spec.prefix}/([^/]+)$`))
    if (one) {
      const id = decodeURIComponent(one[1] ?? '')
      if (id === 'standards') continue
      if (method === 'DELETE') return removePiece(spec.line, id, req.locale ?? 'zh')
      if (method === 'PATCH') return patchOutbox(spec.line, id, req.body ?? '', req.locale ?? 'zh')
      if (method !== 'GET') return json(405, { error: 'Method Not Allowed' })
      const item = findOutbox(spec.line, id)
      if (!item) return json(404, { error: 'Not Found' })
      return json(200, outboxDetail(item))
    }
  }
  return null
}

function filmDetail(film: Film) {
  return {
    id: film.id,
    title: film.title,
    caption: film.caption,
    video: film.video,
    cover: film.cover,
    coverNote: film.coverNote,
    topics: film.topics,
    location: film.location,
    ship: film.ship,
    publishedAt: film.publishedAt,
    updatedAt: updatedAtOf(film.sourcePath),
    generated: film.generated,
    ...pipelineFields(film.line, film.id),
  }
}

function filmListItem(film: Film) {
  return {
    id: film.id,
    title: film.title,
    stage: film.stage,
    revision: film.revision,
    ship: film.ship,
    publishedAt: film.publishedAt,
    updatedAt: updatedAtOf(film.sourcePath),
  }
}

function patchFilm(line: VideoLine, id: string, rawBody: string, locale: StudioLocale = 'zh'): ApiResult {
  const parsed = readJsonBody(rawBody, locale)
  if (!parsed.ok) return parsed.result
  const revision = expectedRevision(parsed.body)
  if (!revision) return fail(400, 'revisionMissing', locale)
  const beforeReady = readinessOf(line, id)
  const result = saveFilm(line, id, parsed.body, revision, locale)
  if (!result.ok) return failWrite(result)
  const clientId = clientIdOf(parsed.body)
  emitDeskWrite(line, id, result.film.revision, changedFields(parsed.body), clientId, beforeReady)
  return json(200, filmDetail(result.film))
}

function handleVideoApi(p: string, method: string, req: ApiRequest): ApiResult | null {
  const line = VIDEO_LINES.find((item) => p === `/api/${item}` || p.startsWith(`/api/${item}/`))
  if (!line) return null
  const prefix = `/api/${line}`
  if (p === `${prefix}/account` && method === 'GET') return accountPayload(line)
  if (p === `${prefix}/standards` && method === 'GET') {
    return json(200, { files: loadPlatformKit(line).standards })
  }
  if (p === prefix && method === 'GET') {
    const { items, readErrors } = readFilms(line)
    return json(200, { items: items.map(filmListItem), readErrors })
  }
  const readiness = p.match(new RegExp(`^${prefix}/([^/]+)/readiness$`))
  if (readiness && method === 'GET') {
    const id = decodeURIComponent(readiness[1] ?? '')
    const film = readFilm(line, id)
    if (!film) return json(404, { error: 'Not Found' })
    return json(200, pipelineFields(line, id)?.readiness ?? { ok: false, exportReady: false, items: [] })
  }
  const stageRoute = p.match(new RegExp(`^${prefix}/([^/]+)/stage$`))
  if (stageRoute && method === 'POST') return changeStage(line, decodeURIComponent(stageRoute[1] ?? ''), req.body ?? '', req.locale ?? 'zh')
  const artifact = p.match(new RegExp(`^${prefix}/([^/]+)/artifacts(?:/([^/]+)(?:/([^/]+))?)?$`))
  if (artifact) return artifactRoute(line, decodeURIComponent(artifact[1] ?? ''), artifact[2], artifact[3], method, req.body ?? '', req.locale ?? 'zh')
  const one = p.match(new RegExp(`^${prefix}/([^/]+)$`))
  if (one) {
    const id = decodeURIComponent(one[1] ?? '')
    if (id === 'account' || id === 'standards') return json(404, { error: 'Not Found' })
    if (method === 'DELETE') return removePiece(line, id, req.locale ?? 'zh')
    const film = readFilm(line, id)
    if (!film) return json(404, { error: 'Not Found' })
    if (method === 'PATCH') return patchFilm(line, id, req.body ?? '', req.locale ?? 'zh')
    if (method !== 'GET') return json(405, { error: 'Method Not Allowed' })
    return json(200, filmDetail(film))
  }
  return json(404, { error: 'Not Found' })
}

function patchArticle(id: string, rawBody: string, locale: StudioLocale = 'zh'): ApiResult {
  const parsed = readJsonBody(rawBody, locale)
  if (!parsed.ok) return parsed.result
  if (id === 'fixture') return fail(403, 'fixtureWrite', locale)
  const revision = expectedRevision(parsed.body)
  if (!revision) return fail(400, 'revisionMissing', locale)
  const beforeReady = readinessOf('wechat', id)
  const result = saveWechatArticle(id, parsed.body as ArticlePatch, revision, locale)
  if (!result.ok) return failWrite(result)
  const clientId = clientIdOf(parsed.body)
  emitDeskWrite('wechat', id, result.data.revision, changedFields(parsed.body), clientId, beforeReady)
  return json(200, result.data)
}

function changeStage(channel: string, id: string, rawBody: string, locale: StudioLocale): ApiResult {
  const parsed = readJsonBody(rawBody, locale)
  if (!parsed.ok) return parsed.result
  const stage = parsed.body.stage
  if (!isStage(stage)) return fail(400, 'stageInvalid', locale)
  const revision = expectedRevision(parsed.body)
  if (!revision) return fail(400, 'revisionMissing', locale)
  const current = getAdapter(channel)?.get(id)
  if (!current) return json(404, { error: 'Not Found' })
  const beforeReady = current.readiness.exportReady
  const result = channel === 'wechat'
    ? setWechatStage(id, stage, revision, locale)
    : isVideoLine(channel)
      ? setFilmStage(channel, id, stage, revision, locale)
      : setOutboxStage(channel as OutboxLine, id, stage, revision, locale)
  if (!result.ok) return failWrite(result)
  const clientId = clientIdOf(parsed.body)
  const after = getAdapter(channel)?.get(id)
  if (after) {
    emitStageChange({
      channel,
      id,
      revision: after.revision,
      from: current.stage,
      to: stage,
      source: 'desk',
      clientId,
      beforeReady,
      afterReady: after.readiness.exportReady,
    })
  }
  if (channel === 'wechat') {
    const doc = loadWechatArticle(id)
    return doc ? json(200, docPayload(doc)) : json(404, { error: 'Not Found' })
  }
  if (isVideoLine(channel)) {
    const film = readFilm(channel, id)
    return film ? json(200, filmDetail(film)) : json(404, { error: 'Not Found' })
  }
  const item = findOutbox(channel as OutboxLine, id)
  return item ? json(200, outboxDetail(item)) : json(404, { error: 'Not Found' })
}

function artifactRoute(
  channel: string,
  id: string,
  kind: string | undefined,
  name: string | undefined,
  method: string,
  rawBody: string,
  locale: StudioLocale,
): ApiResult {
  if (!getAdapter(channel)?.get(id)) return json(404, { error: 'Not Found' })
  if (!kind) {
    if (method !== 'GET') return json(405, { error: 'Method Not Allowed' })
    return json(200, { artifacts: listArtifacts(channel, id) })
  }
  if (!isArtifactKind(kind) || !name) return fail(400, 'artifactInvalid', locale)
  if (method === 'GET') {
    const file = readArtifact(channel, id, kind, name)
    return file ? json(200, file) : json(404, { error: 'Not Found' })
  }
  if (method !== 'PUT') return json(405, { error: 'Method Not Allowed' })
  const parsed = readJsonBody(rawBody, locale)
  if (!parsed.ok) return parsed.result
  const revision = expectedRevision(parsed.body)
  if (!revision) return fail(400, 'revisionMissing', locale)
  const current = getAdapter(channel)?.get(id)
  if (!current || current.revision !== revision) {
    return json(409, { error: apiText(locale, 'revisionConflict'), revision: current?.revision })
  }
  const format = parsed.body.format === 'json' ? 'json' : parsed.body.format === 'md' ? 'md' : null
  if (!format || typeof parsed.body.content !== 'string') return fail(400, 'artifactInvalid', locale)
  try {
    const saved = writeArtifact({ channel, id, kind, name: decodeURIComponent(name), format, content: parsed.body.content })
    emitStudioEvent({ type: 'artifact.saved', channel, id, kind, name: saved.name, source: 'desk', clientId: clientIdOf(parsed.body) })
    markRevisionEmitted(channel, id, current.revision)
    return json(200, saved)
  } catch (err) {
    return json(400, { error: err instanceof Error ? err.message : apiText(locale, 'artifactInvalid') })
  }
}

function channelOfCreatePath(p: string): string | null {
  return (Object.keys(LINE_OUTLETS) as StudioLine[]).find((line) => p === manuscriptApiOfLine(line)) ?? null
}

function manuscriptPayload(channel: string, id: string, locale: StudioLocale): ApiResult {
  if (channel === 'wechat') {
    const doc = loadWechatArticle(id)
    return doc ? json(200, docPayload(doc)) : fail(500, 'createFailed', locale)
  }
  if (isVideoLine(channel)) {
    const film = readFilm(channel, id)
    return film ? json(200, filmDetail(film)) : fail(500, 'createFailed', locale)
  }
  const item = findOutbox(channel as OutboxLine, id)
  return item ? json(200, outboxDetail(item)) : fail(500, 'createFailed', locale)
}

/** 稿单点新建。不是这条路径时返回 null，其余请求仍走 handleApi。 */
export function handleDeskCreate(u: URL, req: ApiRequest = {}): Promise<ApiResult | null> {
  const method = (req.method ?? 'GET').toUpperCase()
  const channel = channelOfCreatePath(requestPath(u))
  if (method !== 'POST' || !channel) return Promise.resolve(null)
  const locale = req.locale ?? 'zh'
  const raw = req.body ?? ''
  const parsed = raw.trim() === '' ? { ok: true as const, body: {} as Record<string, unknown> } : readJsonBody(raw, locale)
  if (!parsed.ok) return Promise.resolve(parsed.result)
  return createDefaultItem(channel, untitledDocumentTitle(locale), 'desk', clientIdOf(parsed.body)).then((result) => {
    if (!result.ok) {
      const status = result.error.code === 'not_found' || result.error.code === 'unknown_channel' ? 404 : 400
      return json(status, { error: result.error.message })
    }
    return manuscriptPayload(channel, result.data.id, locale)
  })
}

function accountPayload(line: StudioLine): ApiResult {
  const file = platformProfileFile(line)
  const defaultPyramid = { idea: '', aims: [] as string[], layers: [] as unknown[] }
  let raw: { avatarFile?: string; name?: string; promise?: string; pyramid?: typeof defaultPyramid }
  if (!existsSync(file)) {
    raw = { name: '', promise: '', avatarFile: '', pyramid: defaultPyramid }
  } else {
    try {
      raw = JSON.parse(readFileSync(file, 'utf8')) as typeof raw
    } catch {
      raw = { name: '', promise: '', avatarFile: '', pyramid: defaultPyramid }
    }
  }
  return json(200, {
    line,
    ...raw,
    pyramid: raw.pyramid ?? defaultPyramid,
    avatarUrl: platformAvatarUrl(line, raw.avatarFile ?? '') ?? '',
  })
}

function patchAccountPyramid(line: StudioLine, rawBody: string, locale: StudioLocale): ApiResult {
  const parsed = readJsonBody(rawBody, locale)
  if (!parsed.ok) return parsed.result
  const normalized = normalizePyramidLayers(parsed.body.layers)
  if (!normalized.ok) return fail(400, normalized.error, locale)
  const saved = savePlatformPyramid(line, normalized.layers)
  if (!saved.ok) return fail(404, saved.error, locale)
  return accountPayload(line)
}

function settingsPayload(): SettingsPayload {
  const settings = readSettings()
  return {
    contentRoot: {
      path: CONTENT_ROOT,
      saved: settings.contentRoot ?? null,
      exists: existsSync(CONTENT_ROOT),
      locked: Boolean(process.env.STUDIO_CONTENT_ROOT?.trim()),
    },
    platformRail: settings.platformRail ?? defaultPlatformRail(),
    home: os.homedir(),
    version: PACKAGE_VERSION,
  }
}

function patchSettings(raw: string, locale: StudioLocale): ApiResult {
  const parsed = readJsonBody(raw, locale)
  if (!parsed.ok) return parsed.result
  const current = readSettings()
  const next = { ...current }
  if ('contentRoot' in parsed.body) {
    if (process.env.STUDIO_CONTENT_ROOT?.trim()) return fail(409, 'contentRootEnvLocked', locale)
    const checked = checkContentRoot(typeof parsed.body.contentRoot === 'string' ? parsed.body.contentRoot : '')
    if (!checked.ok) return fail(400, checked.error, locale)
    next.contentRoot = checked.path
  }
  if ('platformRail' in parsed.body) {
    if (!isPlatformRail(parsed.body.platformRail)) return fail(400, 'badRequest', locale)
    next.platformRail = parsed.body.platformRail
  }
  try {
    writeSettings(next)
  } catch {
    return fail(500, 'settingsSaveFailed', locale)
  }
  return json(200, settingsPayload())
}

function manuscriptLockKey(p: string, method: string): string | null {
  if (!['PATCH', 'POST', 'PUT', 'DELETE'].includes(method)) return null
  const parts = p.split('/').filter(Boolean)
  if (parts[0] !== 'api' || parts.length < 3) return null
  const channel = parts[1] === 'articles' ? 'wechat' : parts[1]
  if (!channel || !(channel in LINE_OUTLETS)) return null
  const id = parts[2]
  if (!id || ['readiness', 'standards', 'account'].includes(id)) return null
  let decoded = id
  try { decoded = decodeURIComponent(id) } catch { return null }
  return `${channel}/${decoded}`
}

/** Desk 的稿件写入口与 MCP 使用同一个跨进程锁名。 */
export async function handleDeskApi(u: URL, req: ApiRequest = {}): Promise<ApiResult | null> {
  const method = (req.method ?? 'GET').toUpperCase()
  const key = manuscriptLockKey(requestPath(u), method)
  if (!key) return handleApi(u, req)
  const locale = req.locale ?? 'zh'
  try {
    return await withFileLock(key, () => handleApi(u, req))
  } catch (error) {
    if (isLockBusy(error)) return json(503, { error: apiText(locale, 'writeBusy') })
    throw error
  }
}

export function handleApi(u: URL, req: ApiRequest = {}): ApiResult | null {
  const p = requestPath(u)
  if (!p.startsWith('/api')) return null
  const method = (req.method ?? 'GET').toUpperCase()
  const locale = req.locale ?? 'zh'
  if (p === '/api/settings') {
    if (method === 'GET') return json(200, settingsPayload())
    if (method === 'PATCH') return patchSettings(req.body ?? '', locale)
    return json(405, { error: 'Method Not Allowed' })
  }
  if (p === '/api/browse' && method === 'GET') {
    const dir = u.searchParams.get('path')?.trim() ?? ''
    if (!dir) return fail(400, 'browsePathAbsolute', locale)
    const result = browseDirectory(dir)
    if (!result.ok) return fail(400, result.error, locale)
    return json(200, { entries: result.entries })
  }
  if (p === '/api/reveal-file' && method === 'POST') {
    const parsed = readJsonBody(req.body ?? '', locale)
    if (!parsed.ok) return parsed.result
    const channel = typeof parsed.body.channel === 'string' ? parsed.body.channel.trim() : ''
    const id = typeof parsed.body.id === 'string' ? parsed.body.id.trim() : ''
    const file = typeof parsed.body.file === 'string' ? parsed.body.file.trim() : ''
    if (!channel || !id || !file) return fail(400, 'badRequest', locale)
    const asset = resolveExistingMediaAsset(channel, id, file)
    if (!asset) return fail(404, 'imageUnreadable', locale)
    revealFile(asset.abs)
    return json(200, { ok: true })
  }
  if (p === '/api/activity') {
    if (method === 'GET') {
      const channel = u.searchParams.get('channel')?.trim() ?? ''
      const id = u.searchParams.get('id')?.trim() ?? ''
      const beforeRaw = u.searchParams.get('before')
      const before = beforeRaw == null || beforeRaw === '' ? undefined : Number(beforeRaw)
      const limitRaw = Number(u.searchParams.get('limit') ?? 20)
      if (!channel || !id || (before != null && !Number.isFinite(before))) return fail(400, 'badRequest', locale)
      const limit = Number.isFinite(limitRaw) ? Math.min(Math.max(Math.floor(limitRaw), 1), 50) : 20
      return json(200, readActivityPage(channel, id, before, limit))
    }
    if (method === 'POST') {
      const parsed = readJsonBody(req.body ?? '', locale)
      if (!parsed.ok) return parsed.result
      const channel = typeof parsed.body.channel === 'string' ? parsed.body.channel.trim() : ''
      const id = typeof parsed.body.id === 'string' ? parsed.body.id.trim() : ''
      const type = typeof parsed.body.type === 'string' ? parsed.body.type : ''
      if (!channel || !id || type !== 'copied') return fail(400, 'badRequest', locale)
      if (!getAdapter(channel)?.get(id)) return json(404, { error: 'Not Found' })
      emitStudioEvent({ type: 'copied', channel, id, source: 'desk', clientId: clientIdOf(parsed.body) })
      return json(200, { ok: true })
    }
    return json(405, { error: 'Method Not Allowed' })
  }
  if (p === '/api/skills' && method === 'GET') {
    return json(200, skillsOverview())
  }
  if (p === '/api/skills/file' && method === 'GET') {
    const dir = u.searchParams.get('dir')?.trim() ?? ''
    const relPath = u.searchParams.get('path')?.trim() ?? ''
    if (!dir || !relPath) return fail(400, 'badRequest', locale)
    const file = readSkillFile(dir, relPath)
    if (!file.ok) return fail(404, 'skillNotFound', locale)
    return json(200, { path: file.path, text: file.text, truncated: file.truncated })
  }
  if (p === '/api/skills/toggle' && method === 'POST') {
    const parsed = readJsonBody(req.body ?? '', locale)
    if (!parsed.ok) return parsed.result
    const dir = typeof parsed.body.dir === 'string' ? parsed.body.dir.trim() : ''
    const enabled = parsed.body.enabled
    if (!dir || typeof enabled !== 'boolean') return fail(400, 'badRequest', locale)
    const updated = setSkillEnabled(dir, enabled)
    if (!updated.ok) {
      return updated.code === 'broken' ? fail(409, 'skillBroken', locale) : fail(404, 'skillNotFound', locale)
    }
    return json(200, updated.overview)
  }
  if (p === '/api/skills/link' && method === 'POST') {
    const parsed = readJsonBody(req.body ?? '', locale)
    if (!parsed.ok) return parsed.result
    const dir = typeof parsed.body.dir === 'string' ? parsed.body.dir.trim() : ''
    const agent = parsed.body.agent
    const linked = parsed.body.linked
    if (!dir || !isSkillAgentId(agent) || typeof linked !== 'boolean') {
      return fail(400, 'badRequest', locale)
    }
    const updated = setSkillAgentLink(dir, agent, linked)
    if (!updated.ok) {
      if (updated.code === 'broken') return fail(409, 'skillBroken', locale)
      if (updated.code === 'occupied') return fail(409, 'skillTargetOccupied', locale)
      return fail(404, 'skillNotFound', locale)
    }
    return json(200, updated.overview)
  }
  const outbox = handleOutboxApi(p, method, req)
  if (outbox) return outbox

  if (p === '/api/search' && method === 'GET') {
    return json(200, searchAll(u.searchParams.get('q') ?? ''))
  }
  if (p === '/api/queue' && method === 'GET') {
    const articleResult = readArticles(ARTICLES_DIR)
    const outboxResults = OUTBOX_LINES.map((line) => readOutbox(outboxDirectory(line), line))
    const filmResults = VIDEO_LINES.map((line) => readFilms(line))
    const all = articleResult.items
    const outboxAll = outboxResults.flatMap((result) => result.items)
    const filmsAll = filmResults.flatMap((result) => result.items)
    const readErrors = [
      ...articleResult.readErrors,
      ...outboxResults.flatMap((result) => result.readErrors),
      ...filmResults.flatMap((result) => result.readErrors),
    ]
    const today = nowDay(new Date())
    const rows = [
      ...all.map(queueItem),
      ...outboxAll.map(outboxQueueItem),
      ...filmsAll.map(filmQueueItem),
    ]
    const published = [
      ...all.filter((a) => a.stage === 'published').map((a) => shippedRow(a, queueItem(a), today)),
      ...outboxAll.filter((item) => item.stage === 'published').map((item) => shippedRow(item, outboxQueueItem(item), today)),
      ...filmsAll.filter((row) => row.stage === 'published').map((row) => shippedRow(row, filmQueueItem(row), today)),
    ].sort((x, y) => (y.publishedAt ?? '').localeCompare(x.publishedAt ?? ''))
    return json(200, {
      draft: rows.filter((row) => row.stage === 'draft'),
      review: rows.filter((row) => row.stage === 'review'),
      published,
      readErrors,
    })
  }
  const platformKit = p.match(/^\/api\/platform-kit\/([^/]+)$/)
  if (platformKit && method === 'GET') {
    const raw = platformKit[1] ?? ''
    if (!(raw in LINE_OUTLETS)) return json(404, { error: 'Not Found' })
    return json(200, loadPlatformKit(raw as StudioLine))
  }
  if (p === '/api/articles' && method === 'GET') {
    const { items, readErrors } = articles()
    return json(200, { items: items.map(articleListItem), readErrors })
  }
  const accountRoute = p.match(/^\/api\/account\/([^/]+)$/)
  if (accountRoute) {
    const line = accountRoute[1] as StudioLine
    if (!(line in LINE_OUTLETS)) return json(404, { error: 'Not Found' })
    if (method === 'GET') return accountPayload(line)
    if (method === 'PATCH') return patchAccountPyramid(line, req.body ?? '', locale)
    return json(405, { error: 'Method Not Allowed' })
  }

  const articleReadiness = p.match(/^\/api\/articles\/([^/]+)\/readiness$/)
  if (articleReadiness && method === 'GET') {
    const doc = loadWechatArticle(decodeURIComponent(articleReadiness[1] ?? ''))
    if (!doc) return json(404, { error: 'Not Found' })
    return json(200, wechatReadiness(doc))
  }
  const articleStage = p.match(/^\/api\/articles\/([^/]+)\/stage$/)
  if (articleStage && method === 'POST') return changeStage('wechat', decodeURIComponent(articleStage[1] ?? ''), req.body ?? '', locale)
  const articleArtifact = p.match(/^\/api\/articles\/([^/]+)\/artifacts(?:\/([^/]+)(?:\/([^/]+))?)?$/)
  if (articleArtifact) {
    return artifactRoute(
      'wechat',
      decodeURIComponent(articleArtifact[1] ?? ''),
      articleArtifact[2],
      articleArtifact[3],
      method,
      req.body ?? '',
      locale,
    )
  }
  const articleOne = p.match(/^\/api\/articles\/([^/]+)$/)
  if (articleOne) {
    const id = decodeURIComponent(articleOne[1] ?? '')
    if (method === 'DELETE') return removePiece('wechat', id, locale)
    if (method === 'PATCH') return patchArticle(id, req.body ?? '', locale)
    if (method !== 'GET') return json(405, { error: 'Method Not Allowed' })
    const doc = loadWechatArticle(id)
    if (!doc) return json(404, { error: 'Not Found' })
    return json(200, docPayload(doc))
  }

  const video = handleVideoApi(p, method, req)
  if (video) return video

  return json(404, { error: 'Not Found' })
}
