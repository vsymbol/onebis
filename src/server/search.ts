import { mkdirSync, readdirSync, rmSync, statSync, type Dirent } from 'node:fs'
import path from 'node:path'
import Database from 'better-sqlite3'
import { loadArticle } from '../core/article.ts'
import { blocksText } from '../core/blocks.ts'
import { subscribeStudioEvents, type StoredEvent } from '../core/events.ts'
import { isVideoLine, VIDEO_LINES } from '../core/kindBase.ts'
import { isBlockItem, OUTBOX_LINES, outboxRoute, readOutboxItem, type OutboxLine } from '../core/outbox.ts'
import { readFilm } from '../lines/film.ts'
import { ARTICLES_DIR, CONTENT_ROOT, channelItemsDir } from '../paths.ts'

type SearchField = 'title' | 'digest' | 'body'
type SearchHit = { field: SearchField; snippet: string }
type SearchDoc = { collection: string; id: string; href: string; title: string; digest: string; body: string }
type SearchRow = Omit<SearchDoc, 'id'> & { item_id: string }

const SCHEMA_VERSION = 1
const INDEX_DIR = path.join(CONTENT_ROOT, '.onebis', 'index')
const INDEX_FILE = path.join(INDEX_DIR, 'search.db')

// SQLite FTS5 官方外部内容表：正文只存 documents 一份，FTS 表只保留倒排索引，
// 增删改由触发器同步到 trigram 分词器。
const SCHEMA = `
CREATE TABLE documents (
  rowid INTEGER PRIMARY KEY,
  collection TEXT NOT NULL,
  item_id TEXT NOT NULL,
  href TEXT NOT NULL,
  stamp TEXT NOT NULL,
  title TEXT NOT NULL,
  digest TEXT NOT NULL,
  body TEXT NOT NULL,
  UNIQUE(collection, item_id)
);
CREATE VIRTUAL TABLE documents_fts USING fts5(
  title,
  digest,
  body,
  content='documents',
  content_rowid='rowid',
  tokenize='trigram'
);
CREATE TRIGGER documents_ai AFTER INSERT ON documents BEGIN
  INSERT INTO documents_fts(rowid, title, digest, body) VALUES (new.rowid, new.title, new.digest, new.body);
END;
CREATE TRIGGER documents_ad AFTER DELETE ON documents BEGIN
  INSERT INTO documents_fts(documents_fts, rowid, title, digest, body) VALUES ('delete', old.rowid, old.title, old.digest, old.body);
END;
CREATE TRIGGER documents_au AFTER UPDATE ON documents BEGIN
  INSERT INTO documents_fts(documents_fts, rowid, title, digest, body) VALUES ('delete', old.rowid, old.title, old.digest, old.body);
  INSERT INTO documents_fts(rowid, title, digest, body) VALUES (new.rowid, new.title, new.digest, new.body);
END;
PRAGMA user_version = ${SCHEMA_VERSION};
`

const UPSERT_SQL = `
INSERT INTO documents (collection, item_id, href, stamp, title, digest, body)
VALUES (@collection, @id, @href, @stamp, @title, @digest, @body)
ON CONFLICT(collection, item_id) DO UPDATE SET
  href = excluded.href,
  stamp = excluded.stamp,
  title = excluded.title,
  digest = excluded.digest,
  body = excluded.body
`
const REMOVE_SQL = 'DELETE FROM documents WHERE collection = ? AND item_id = ?'
const DOCUMENTS_SQL = 'SELECT collection, item_id, stamp FROM documents'
const MATCH_SQL = `
  SELECT d.collection, d.item_id, d.href, d.title, d.digest, d.body
  FROM documents_fts JOIN documents d ON d.rowid = documents_fts.rowid
  WHERE documents_fts MATCH ?
  ORDER BY bm25(documents_fts, 8.0, 3.0, 1.0)
`
const LIKE_SQL = `
  SELECT collection, item_id, href, title, digest, body
  FROM documents
  WHERE title LIKE @like ESCAPE '\\' OR digest LIKE @like ESCAPE '\\' OR body LIKE @like ESCAPE '\\'
  ORDER BY (title LIKE @like ESCAPE '\\') DESC, (digest LIKE @like ESCAPE '\\') DESC, collection, item_id
`

type SearchStore = {
  db: Database.Database
  upsert: Database.Statement
  remove: Database.Statement
  documents: Database.Statement
  match: Database.Statement
  like: Database.Statement
}

function initialize(db: Database.Database): SearchStore {
  try {
    db.pragma('busy_timeout = 5000')
    db.pragma('journal_mode = WAL')
    if (db.pragma('user_version', { simple: true }) !== SCHEMA_VERSION) {
      db.exec(`DROP TABLE IF EXISTS documents_fts; DROP TABLE IF EXISTS documents; ${SCHEMA}`)
    }
    return {
      db,
      upsert: db.prepare(UPSERT_SQL),
      remove: db.prepare(REMOVE_SQL),
      documents: db.prepare(DOCUMENTS_SQL),
      match: db.prepare(MATCH_SQL),
      like: db.prepare(LIKE_SQL),
    }
  } catch (error) {
    db.close()
    throw error
  }
}

let store: SearchStore | null = null

function isOutboxLine(channel: string): channel is OutboxLine {
  return (OUTBOX_LINES as readonly string[]).includes(channel)
}

function collectionOf(channel: string): string | null {
  if (channel === 'wechat') return 'wechat.articles'
  if (isOutboxLine(channel)) return `${channel}.${outboxRoute(channel)}`
  if (isVideoLine(channel)) return `${channel}.films`
  return null
}

function safeItemId(id: string): boolean {
  return /^[\w.-]+$/.test(id) && id !== '.' && id !== '..'
}

function stampOf(channel: string, id: string): string | null {
  try {
    const dir = path.join(channelItemsDir(channel), id)
    const content = statSync(path.join(dir, 'content.json'))
    const meta = statSync(path.join(dir, 'item.json'))
    if (!content.isFile() || !meta.isFile()) return null
    return `${content.mtimeMs}:${content.size}:${meta.mtimeMs}:${meta.size}`
  } catch {
    return null
  }
}

function flatten(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function buildDoc(channel: string, id: string): SearchDoc | null {
  const collection = collectionOf(channel)
  if (!collection) return null
  if (channel === 'wechat') {
    const article = loadArticle(path.join(ARTICLES_DIR, id), id)
    if (!article) return null
    return {
      collection,
      id,
      href: `/wechat/articles/${id}`,
      title: flatten(article.title),
      digest: flatten(article.digest ?? ''),
      body: flatten(blocksText(article.blocks)),
    }
  }
  if (isOutboxLine(channel)) {
    const item = readOutboxItem(channel, id)
    if (!item) return null
    const route = outboxRoute(channel)
    return {
      collection,
      id,
      href: `/${item.line}/${route}/${item.id}`,
      title: flatten(item.title),
      digest: '',
      body: flatten(isBlockItem(item) ? blocksText(item.blocks) : [item.body, ...item.topics].filter(Boolean).join('\n')),
    }
  }
  if (isVideoLine(channel)) {
    const film = readFilm(channel, id)
    if (!film) return null
    return {
      collection,
      id,
      href: `/${film.line}/films/${film.id}`,
      title: flatten(film.title),
      digest: '',
      body: flatten(
        [film.script, film.caption, ...film.shots.map((shot) => `${shot.action}\n${shot.voiceover}`)]
          .filter(Boolean)
          .join('\n'),
      ),
    }
  }
  return null
}

function applyItem(s: SearchStore, channel: string, id: string, knownStamp?: string): void {
  const collection = collectionOf(channel)
  if (!collection || !safeItemId(id)) return
  const stamp = knownStamp ?? stampOf(channel, id)
  let doc: SearchDoc | null = null
  if (stamp) {
    try {
      doc = buildDoc(channel, id)
    } catch {
      doc = null
    }
  }
  if (!doc) {
    s.remove.run(collection, id)
    return
  }
  s.upsert.run({ ...doc, stamp })
}

function sourceItems(): { channel: string; id: string; stamp: string }[] {
  const rows: { channel: string; id: string; stamp: string }[] = []
  for (const channel of ['wechat', ...OUTBOX_LINES, ...VIDEO_LINES]) {
    let entries: Dirent[]
    try {
      entries = readdirSync(channelItemsDir(channel), { withFileTypes: true })
    } catch {
      continue
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || entry.name.includes('.prev')) continue
      const stamp = stampOf(channel, entry.name)
      if (stamp) rows.push({ channel, id: entry.name, stamp })
    }
  }
  return rows
}

function syncStore(s: SearchStore): void {
  const stored = new Map<string, { collection: string; id: string; stamp: string }>()
  for (const row of s.documents.all() as { collection: string; item_id: string; stamp: string }[]) {
    stored.set(`${row.collection}\u0000${row.item_id}`, { collection: row.collection, id: row.item_id, stamp: row.stamp })
  }
  const seen = new Set<string>()
  const changed: { channel: string; id: string; stamp: string }[] = []
  for (const entry of sourceItems()) {
    const collection = collectionOf(entry.channel)
    if (!collection) continue
    const key = `${collection}\u0000${entry.id}`
    seen.add(key)
    if (stored.get(key)?.stamp !== entry.stamp) changed.push(entry)
  }
  s.db.transaction(() => {
    for (const [key, row] of stored) {
      if (!seen.has(key)) s.remove.run(row.collection, row.id)
    }
    for (const entry of changed) applyItem(s, entry.channel, entry.id, entry.stamp)
  })()
}

function handleEvent(s: SearchStore, event: StoredEvent): void {
  if (event.type === 'item.deleted') {
    const collection = collectionOf(event.channel)
    if (!collection) return
    s.db.transaction(() => s.remove.run(collection, event.id))()
    return
  }
  if (event.type !== 'item.created' && event.type !== 'item.updated') return
  if (!collectionOf(event.channel)) return
  s.db.transaction(() => applyItem(s, event.channel, event.id))()
}

function closeStore(failed: SearchStore | null = store): void {
  if (failed && store === failed) store = null
  try {
    failed?.db.close()
  } catch {
    /* 索引已经损坏时，关闭连接也可能失败。 */
  }
}

function openStore(): SearchStore {
  mkdirSync(INDEX_DIR, { recursive: true })
  let opened: SearchStore
  try {
    opened = initialize(new Database(INDEX_FILE))
  } catch {
    for (const suffix of ['', '-wal', '-shm']) rmSync(`${INDEX_FILE}${suffix}`, { force: true })
    opened = initialize(new Database(INDEX_FILE))
  }
  try {
    syncStore(opened)
  } catch (error) {
    closeStore(opened)
    throw error
  }
  subscribeStudioEvents((event) => {
    try {
      handleEvent(opened, event)
    } catch (error) {
      console.error('更新搜索索引失败', error)
      closeStore(opened)
    }
  })
  return opened
}

process.prependOnceListener('exit', () => closeStore())

function searchFields(fields: [SearchField, string][], needle: string): SearchHit[] {
  const lowerNeedle = needle.toLowerCase()
  const hits: SearchHit[] = []
  for (const [field, text] of fields) {
    let rest = text
    for (let count = 0; count < 3; count += 1) {
      const at = rest.toLowerCase().indexOf(lowerNeedle)
      if (at < 0) break
      const start = Math.max(0, at - 42)
      const end = Math.min(rest.length, at + needle.length + 64)
      hits.push({
        field,
        snippet: `${start > 0 ? '…' : ''}${rest.slice(start, end)}${end < rest.length ? '…' : ''}`,
      })
      rest = rest.slice(at + needle.length)
    }
  }
  return hits.slice(0, 6)
}

function ftsQuery(needle: string): string {
  return `"${needle.replaceAll('"', '""')}"`
}

function likeQuery(needle: string): string {
  return `%${needle.replace(/[\\%_]/g, '\\$&')}%`
}

export function searchAll(query: string) {
  const needle = query.replaceAll('\0', '').trim()
  const items: { collection: string; id: string; title: string; href: string; hits: SearchHit[] }[] = []
  if (!needle) return { query: '', total: 0, items }
  store ??= openStore()
  const rows = (Array.from(needle).length >= 3 ? store.match.all(ftsQuery(needle)) : store.like.all({ like: likeQuery(needle) })) as SearchRow[]
  for (const row of rows) {
    const hits = searchFields(
      [
        ['title', row.title],
        ['digest', row.digest],
        ['body', row.body],
      ],
      needle,
    )
    if (hits.length) {
      items.push({ collection: row.collection, id: row.item_id, title: row.title, href: row.href, hits })
    }
  }
  return { query: needle, total: items.reduce((sum, item) => sum + item.hits.length, 0), items }
}