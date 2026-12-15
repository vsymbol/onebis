import path from 'node:path'
import { listArtifacts } from '../core/artifacts.ts'
import { blockedExport } from '../core/exportGate.ts'
import { exportRequired } from '../core/publishSpec.ts'
import { type VideoLine } from '../core/kindBase.ts'
import { composePublishText, formatTopicList } from '../core/platformContent.ts'
import { createFilm, readFilm, readFilms, removeFilmFile, saveFilm, setFilmStage, type Film, type FilmPatch } from '../lines/film.ts'
import { LINE_OUTLETS } from '../core/ship.ts'
import { ChannelFailure, raise } from './errors.ts'
import type { AssetRef, ChannelAdapter, FieldSpec } from './types.ts'
import {
  LIMITS,
  assetRef,
  contentTypeSpec,
  finishBundle,
  matchesQuery,
  projectItem,
  relPath,
  requirementsOf,
  summaryOf,
  updatedAtOf,
} from './view.ts'

const SPECS: FieldSpec[] = [
  { name: 'title', type: 'string' },
  { name: 'caption', type: 'string', note: '随视频发布的说明文字，不是口播脚本' },
  { name: 'topics', type: 'array', example: ['话题'] },
  { name: 'location', type: 'string' },
  { name: 'cover', type: 'string', note: '当前稿件 assets 中的封面图片文件名' },
  { name: 'video', type: 'string', example: 'video.mp4', requiredFor: exportRequired('douyin', 'video'), note: '当前稿件 assets 目录中的视频文件名' },
]

const REQUIREMENTS = requirementsOf(SPECS)
const CONTENT_TYPES = [contentTypeSpec('film', SPECS, ['video'], ['video'])]

const LABEL: Record<VideoLine, string> = {
  douyin: '抖音',
  'wechat-channels': '视频号',
}

function videoAsset(film: Film): AssetRef | null {
  if (!film.video) return null
  return assetRef(path.join(path.dirname(film.sourcePath), 'assets', film.video), 'video', film.video)
}

function detailOf(line: VideoLine, id: string) {
  const film = readFilm(line, id)
  if (!film) return null
  const assets: AssetRef[] = []
  const video = videoAsset(film)
  if (video) assets.push(video)
  if (film.cover) {
    const cover = assetRef(path.join(path.dirname(film.sourcePath), 'assets', film.cover), 'cover', film.cover)
    if (cover) assets.push(cover)
  }
  return projectItem({
    summary: {
      channel: line,
      id: film.id,
      itemPath: relPath(path.dirname(film.sourcePath)),
      title: film.title,
      stage: film.stage,
      contentType: film.contentType || 'film',
      outlets: [...LINE_OUTLETS[line]],
      publishedAt: film.publishedAt,
      updatedAt: updatedAtOf(film.sourcePath),
    },
    content: {
      id: film.id,
      title: film.title,
      caption: film.caption,
      video: film.video,
      cover: film.cover,
      topics: film.topics,
      location: film.location,
      ship: film.ship,
    },
    fieldSpecs: SPECS,
    requirements: REQUIREMENTS,
    assets,
    ship: film.ship,
    revision: film.revision,
    publishedRevision: film.publishedRevision,
    artifacts: listArtifacts(line, id),
  })
}

function mustDetail(line: VideoLine, id: string) {
  const detail = detailOf(line, id)
  if (!detail) raise({ code: 'not_found', message: `未找到视频稿件 ${id}`, nextAction: '先调用 list_items 确认稿件 ID' })
  return detail
}

function fromSave(status: number, error: string, revision?: string): never {
  if (status === 404) raise({ code: 'not_found', message: error, nextAction: '先调用 list_items 确认稿件 ID' })
  if (status === 409) {
    raise({
      code: error.includes('阶段') ? 'invalid_transition' : 'conflict',
      message: error,
      nextAction: revision ? `请重新调用 get_item 核对最新内容和 revision 后重试；当前 revision 为 ${revision}` : '请重新调用 get_item 核对当前阶段和 revision 后重试',
    })
  }
  raise({ code: 'invalid_patch', message: error })
}

export function filmAdapter(line: VideoLine): ChannelAdapter {
  return {
    id: line,
    label: LABEL[line],
    contentKind: 'video',
    contentType: 'film',
    contentTypes: CONTENT_TYPES,
    outlets: LINE_OUTLETS[line],
    fieldSpecs: SPECS,
    requirements: REQUIREMENTS,
    exportFormats: ['video'],
    limits: { ...LIMITS[line] },
    list(filter) {
      const { items, readErrors } = readFilms(line)
      const rows = items.flatMap((film) => {
        if (filter.stage && film.stage !== filter.stage) return []
        if (!matchesQuery(film.id, film.title, filter.query)) return []
        const detail = detailOf(line, film.id)
        return detail ? [summaryOf(detail)] : []
      })
      return { rows, readErrors }
    },
    get: (id) => detailOf(line, id),
    create(title, fields, contentType) {
      if (contentType && contentType !== 'film') {
        raise({ code: 'invalid_patch', message: '视频平台只支持 contentType=film，请使用 film 或省略该参数', field: 'contentType' })
      }
      const created = createFilm(line, title)
      if (!created.ok) fromSave(created.status, created.error)
      try {
        if (fields && Object.keys(fields).length > 0) {
          const saved = saveFilm(line, created.film.id, fields as FilmPatch, created.film.revision)
          if (!saved.ok) {
            removeFilmFile(created.film)
            fromSave(saved.status, saved.error, saved.revision)
          }
        }
      } catch (err) {
        if (err instanceof ChannelFailure) throw err
        removeFilmFile(created.film)
        throw err
      }
      return mustDetail(line, created.film.id)
    },
    save(id, patch, expectedRevision) {
      const saved = saveFilm(line, id, patch as FilmPatch, expectedRevision)
      if (!saved.ok) fromSave(saved.status, saved.error, saved.revision)
      return mustDetail(line, id)
    },
    check(id) {
      return mustDetail(line, id).readiness
    },
    setStage(id, stage) {
      const current = mustDetail(line, id)
      const saved = setFilmStage(line, id, stage, current.revision)
      if (!saved.ok) fromSave(saved.status, saved.error, saved.revision)
      return mustDetail(line, id)
    },
    export(id, outlet, _format) {
      const detail = mustDetail(line, id)
      if (!detail.readiness.exportReady) {
        raise({
          code: 'export_blocked',
          message: blockedExport(detail.readiness),
        })
      }
      const film = readFilm(line, id)
      if (!film?.video) raise({ code: 'not_found', message: `稿件 ${id} 尚未填写 video，请用 save_item 填写后再导出` })
      const video = videoAsset(film)
      if (!video?.exists) raise({ code: 'export_blocked', message: '本地视频文件不存在，请检查 video 字段和 assets 目录中的文件', field: 'video' })
      return finishBundle({
        channel: line,
        contentKind: 'video',
        outlet,
        format: 'video',
        title: film.title,
        text: composePublishText({ channel: line, title: film.title, body: film.caption, topics: film.topics, meta: { location: film.location }, formatTopics: formatTopicList }),
        assets: [video, ...(film.cover ? [assetRef(path.join(path.dirname(film.sourcePath), 'assets', film.cover), 'cover', film.cover)].filter((asset): asset is AssetRef => Boolean(asset)) : [])],
      })
    },
  }
}
