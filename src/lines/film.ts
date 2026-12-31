import { existsSync, readdirSync, readFileSync, rmSync, unlinkSync } from 'node:fs'
import path from 'node:path'
import { apiText, type ApiMessageKey } from '../locale/apiCopy.ts'
import type { StudioLocale } from '../locale.ts'
import { channelItemsDir } from '../paths.ts'
import { matchesRevision, readItemMeta, readItemMetaFile, reserveNextItemDir, revisionOfContent, saveItemContent, writeItemMeta, writeItemStage } from '../core/itemStore.ts'
import { writeAllowedJson } from '../core/save.ts'
import { isStage, sortStudioList, type Stage } from '../core/status.ts'
import { nowDay } from '../core/topic.ts'
import type { VideoLine } from '../core/kindBase.ts'
import { LINE_OUTLETS, parseShip, type FileMetaPatch, type Ship } from '../core/ship.ts'
import { isCoverAssetFileName, isVideoAssetFileName } from '../core/mediaAssets.ts'

export type FilmShot = {
  id: string
  action: string
  voiceover: string
  characterId: string
  still: string
}

export type Film = {
  line: VideoLine
  id: string
  title: string
  recipe: 'education' | 'promo'
  stage: Stage
  contentType: string
  revision: string
  publishedRevision: string | null
  script: string
  caption: string
  shots: FilmShot[]
  video: string
  cover: string
  coverNote: string
  topics: string[]
  location: string
  ship: Ship
  publishedAt: string | null
  /** 采纳后还没改过的模型句子。 */
  generated: string[]
  sourcePath: string
}

function asRecord(value: unknown, sourcePath: string): Record<string, unknown> {
  if (typeof value !== 'object' || value == null || Array.isArray(value)) {
    throw new Error(`${sourcePath} 须是对象`)
  }
  return value as Record<string, unknown>
}

export function parseFilm(raw: string, sourcePath: string, line: VideoLine, expectedId?: string): Film {
  const d = asRecord(JSON.parse(raw) as unknown, sourcePath)
  const id = String(d.id ?? '')
  const title = String(d.title ?? '')
  const recipe = d.recipe
  if (!id || !title) throw new Error(`${sourcePath} 缺 id 或 title`)
  if (expectedId && id !== expectedId) throw new Error(`${sourcePath} 的目录名与 JSON id 不一致`)
  if (recipe !== 'education' && recipe !== 'promo') throw new Error(`${sourcePath} recipe 不合法`)
  const stored = readItemMetaFile(path.join(path.dirname(sourcePath), 'item.json'))
  const meta = stored
    ? { ...stored, revision: revisionOfContent(raw) }
    : {
        stage: 'draft' as const,
        contentType: 'film',
        revision: '',
        publishedRevision: null,
        publishedAt: null,
      }
  const generated = stored?.generated ?? []
  if (!Array.isArray(d.shots)) throw new Error(`${sourcePath} shots 须是数组`)
  const shots = d.shots.map((row, i) => {
    const s = asRecord(row, `${sourcePath} shots[${i}]`)
    return {
      id: String(s.id ?? String(i)),
      action: String(s.action ?? ''),
      voiceover: String(s.voiceover ?? ''),
      characterId: String(s.characterId ?? ''),
      still: String(s.still ?? ''),
    }
  })
  const ship = parseShip(d.ship, LINE_OUTLETS[line], sourcePath)
  const video = String(d.video ?? '')
  if (video && !isVideoAssetFileName(video)) {
    throw new Error(`${sourcePath} video 不合法`)
  }
  const topics = Array.isArray(d.topics) ? d.topics.map((topic) => String(topic)) : []
  if (d.coverNote != null && typeof d.coverNote !== 'string') throw new Error(`${sourcePath} coverNote 须是字符串`)
  return {
    line,
    id,
    title,
    recipe,
    stage: meta.stage,
    contentType: meta.contentType,
    revision: meta.revision,
    publishedRevision: meta.publishedRevision,
    script: String(d.script ?? ''),
    caption: String(d.caption ?? ''),
    shots,
    video,
    cover: String(d.cover ?? ''),
    coverNote: String(d.coverNote ?? ''),
    topics,
    location: String(d.location ?? ''),
    ship,
    publishedAt: meta.publishedAt,
    generated,
    sourcePath,
  }
}

export function readFilm(line: VideoLine, id: string): Film | null {
  if (!/^[\w.-]+$/.test(id) || id === '.' || id === '..') return null
  const file = path.join(channelItemsDir(line), id, 'content.json')
  if (!existsSync(file)) return null
  return parseFilm(readFileSync(file, 'utf8'), file, line, id)
}

export function readFilms(line: VideoLine): { items: Film[]; readErrors: string[] } {
  const dir = channelItemsDir(line)
  if (!existsSync(dir)) return { items: [], readErrors: [] }
  const rows: Film[] = []
  const readErrors: string[] = []
  for (const entry of readdirSync(dir, { withFileTypes: true }).filter((row) => row.isDirectory())) {
    const file = path.join(dir, entry.name, 'content.json')
    if (!existsSync(file) || !existsSync(path.join(dir, entry.name, 'item.json'))) continue
    try {
      rows.push(parseFilm(readFileSync(file, 'utf8'), file, line, entry.name))
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT' && !existsSync(path.dirname(file))) continue
      const reason = error instanceof Error ? `：${error.message}` : ''
      readErrors.push(`${line}/${entry.name} 的稿件无法读取：${file}${reason}`)
    }
  }
  return { items: sortStudioList(rows), readErrors }
}

export function loadFilms(line: VideoLine): Film[] {
  const { items, readErrors } = readFilms(line)
  if (readErrors.length) throw new Error(readErrors.join('\n'))
  return items
}

export type FilmPatch = {
  title?: unknown
  caption?: unknown
  video?: unknown
  cover?: unknown
  coverNote?: unknown
  topics?: unknown
  location?: unknown
  generatedText?: unknown
} & FileMetaPatch

export type FilmWriteResult = { ok: true; film: Film } | { ok: false; status: number; error: string; revision?: string }

function failFilm(status: number, key: ApiMessageKey, locale: StudioLocale, revision?: string): FilmWriteResult {
  return { ok: false, status, error: apiText(locale, key), ...(revision ? { revision } : {}) }
}

export function saveFilm(
  line: VideoLine,
  id: string,
  patch: FilmPatch,
  expectedRevision: string | undefined,
  locale: StudioLocale = 'zh',
): FilmWriteResult {
  const film = readFilm(line, id)
  if (!film) return { ok: false, status: 404, error: 'Not Found' }
  const saved = saveItemContent({
    channel: line,
    id,
    sourcePath: film.sourcePath,
    patch,
    expectedRevision,
    contentKind: 'video',
    locale,
    mutate(file) {
      if (patch.title != null) {
        if (typeof patch.title !== 'string' || patch.title.trim() === '') return apiText(locale, 'titleInvalid')
        file.title = patch.title.trim()
      }
      if (patch.caption != null) {
        if (typeof patch.caption !== 'string') return 'caption 须是字符串'
        file.caption = patch.caption
      }
      if (patch.video !== undefined) {
        if (typeof patch.video !== 'string' || (patch.video !== '' && !isVideoAssetFileName(patch.video))) {
          return 'video 须是当前稿件 assets 中的视频文件名'
        }
        file.video = patch.video
      }
      if (patch.cover !== undefined) {
        if (typeof patch.cover !== 'string' || (patch.cover !== '' && !isCoverAssetFileName(patch.cover))) {
          return 'cover 须是当前稿件 assets 中的图片文件名'
        }
        file.cover = patch.cover
      }
      if (patch.coverNote !== undefined) {
        if (typeof patch.coverNote !== 'string') return 'coverNote 须是字符串'
        file.coverNote = patch.coverNote
      }
      if (patch.topics !== undefined) {
        if (!Array.isArray(patch.topics) || patch.topics.some((topic) => typeof topic !== 'string')) {
          return 'topics 须是字符串数组'
        }
        file.topics = patch.topics.map((topic) => String(topic).trim()).filter(Boolean)
      }
      if (patch.location !== undefined) {
        if (typeof patch.location !== 'string') return 'location 须是字符串'
        file.location = patch.location
      }
      return null
    },
    validate(file) {
      parseFilm(JSON.stringify(file), film.sourcePath, line)
    },
  })
  if (!saved.ok) return saved
  return { ok: true, film: parseFilm(readFileSync(film.sourcePath, 'utf8'), film.sourcePath, line) }
}

export function setFilmStage(
  line: VideoLine,
  id: string,
  stage: string,
  expectedRevision: string | undefined,
  locale: StudioLocale = 'zh',
): FilmWriteResult {
  const film = readFilm(line, id)
  if (!film) return { ok: false, status: 404, error: 'Not Found' }
  if (!isStage(stage)) return failFilm(400, 'stageInvalid', locale)
  const meta = readItemMeta(line, id)
  if (!meta) return { ok: false, status: 404, error: 'Not Found' }
  const verdict = matchesRevision(meta, expectedRevision)
  if (verdict === 'missing') return failFilm(400, 'revisionMissing', locale)
  if (verdict === 'conflict') return failFilm(409, 'revisionConflict', locale, meta.revision)
  const written = writeItemStage(line, id, stage, nowDay(new Date()))
  if (written === 'invalid_transition') return failFilm(409, 'invalidTransition', locale)
  const next = readFilm(line, id)
  if (!next) return { ok: false, status: 404, error: 'Not Found' }
  return { ok: true, film: next }
}

export function createFilm(line: VideoLine, title: string, locale: StudioLocale = 'zh'): FilmWriteResult {
  if (title.trim() === '') return failFilm(400, 'titleInvalid', locale)
  const { id, dir: itemDir } = reserveNextItemDir(line)
  const file = path.join(itemDir, 'content.json')
  const outlet = LINE_OUTLETS[line][0]
  const blank = {
    id,
    title: title.trim(),
    recipe: 'education',
    script: '',
    caption: '',
    shots: [],
    video: '',
    cover: '',
    coverNote: '',
    topics: [],
    location: '',
    ship: { [outlet]: { url: '', stats: null } },
  }
  try {
    writeAllowedJson(file, blank)
    writeItemMeta(
      line,
      id,
      {
        title: title.trim(),
        contentKind: 'video',
        contentType: 'film',
        stage: 'draft',
        publishedRevision: null,
        publishedAt: null,
        ship: blank.ship,
      },
      file,
    )
    return { ok: true, film: parseFilm(readFileSync(file, 'utf8'), file, line) }
  } catch (err) {
    if (existsSync(file)) unlinkSync(file)
    return { ok: false, status: 400, error: err instanceof Error ? err.message : apiText(locale, 'filmInvalid') }
  }
}

export function removeFilmFile(film: Film): void {
  const dir = path.dirname(film.sourcePath)
  if (path.basename(film.sourcePath) === 'content.json' && existsSync(dir)) {
    rmSync(dir, { recursive: true, force: true })
    return
  }
  if (existsSync(film.sourcePath)) unlinkSync(film.sourcePath)
}
