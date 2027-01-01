import { articleSections, type Block } from '../../../src/core/blocks.ts'
import { HEAD_COVER, HEAD_TITLE } from '../../../src/core/preview.ts'
import type { StudioCopy } from '../lib/copy/index.ts'

/**
 * 各产线共用的目录项。anchor 对应编辑区里 `[data-edit]` 的值；
 * 目录点击、滚动高亮和预览定位都只认这一个标识。
 */
export type OutlineSection = {
  anchor: string
  title: string
  no?: string
}

/** 不是块锚点的字段锚点。块章节仍用块下标，和检查跳转保持一致。 */
export const FIELD_ANCHOR = {
  body: 'field.body',
  topics: 'field.topics',
  images: 'field.images',
  script: 'field.script',
  caption: 'field.caption',
  cut: 'field.cut',
  stage: 'field.stage',
  ship: 'field.ship',
  notes: 'field.notes',
  meta: 'field.meta',
} as const

function withShip(rows: OutlineSection[], copy: StudioCopy, ship: boolean): OutlineSection[] {
  return ship ? [...rows, { anchor: FIELD_ANCHOR.ship, title: copy.ship.record }] : rows
}

/** 长文稿：目录按编辑区的字段顺序——标题、封面、正文分节、摘要、发布信息、发布记录。 */
export function blockOutline(
  blocks: Block[],
  copy: StudioCopy,
  {
    cover = false,
    summary = false,
    summaryAnchor = `${FIELD_ANCHOR.meta}.summary`,
    info = false,
    ship = false,
  }: { cover?: boolean; summary?: boolean; summaryAnchor?: string; info?: boolean; ship?: boolean } = {},
): OutlineSection[] {
  const rows: OutlineSection[] = [{ anchor: HEAD_TITLE, title: copy.field.title }]
  if (cover) rows.push({ anchor: HEAD_COVER, title: copy.field.cover })
  rows.push(...articleSections(blocks).map((section) => ({ anchor: section.anchor, title: section.title, no: section.no })))
  if (summary) rows.push({ anchor: summaryAnchor, title: copy.field.digest })
  if (info) rows.push({ anchor: FIELD_ANCHOR.meta, title: copy.platformField.infoGroup })
  return withShip(rows, copy, ship)
}

/** 公众号底稿：每个栏位一段，栏位名就是目录。 */
export function notesOutline(notes: readonly { name: string; label: string }[]): OutlineSection[] {
  return notes.map((note, index) => ({ anchor: `${FIELD_ANCHOR.notes}.${index}`, title: note.label || note.name }))
}

/** 图片稿：配图、标题、正文、可选话题、发布记录。 */
export function xiaohongshuOutline(copy: StudioCopy, { ship = true, topics = true }: { ship?: boolean; topics?: boolean } = {}): OutlineSection[] {
  const rows: OutlineSection[] = [
    { anchor: FIELD_ANCHOR.images, title: copy.outbox.images },
    { anchor: HEAD_TITLE, title: copy.field.title },
    { anchor: FIELD_ANCHOR.body, title: copy.field.body },
  ]
  if (topics) rows.push({ anchor: FIELD_ANCHOR.topics, title: copy.field.topics })
  return withShip(rows, copy, ship)
}

/** 动态：正文和发布记录。配图附在正文卡片内，管理名称只用于稿件列表。 */
export function postOutline(copy: StudioCopy, { ship = true }: { ship?: boolean } = {}): OutlineSection[] {
  return withShip([{ anchor: FIELD_ANCHOR.body, title: copy.field.body }], copy, ship)
}

/** 视频稿：视频、标题、发布说明和发布元数据。 */
export function filmOutline(copy: StudioCopy, { ship = true }: { ship?: boolean } = {}): OutlineSection[] {
  return withShip(
    [
      { anchor: FIELD_ANCHOR.cut, title: copy.douyin.video },
      { anchor: `${FIELD_ANCHOR.meta}.cover`, title: copy.platformField.label.cover },
      { anchor: HEAD_TITLE, title: copy.field.title },
      { anchor: FIELD_ANCHOR.caption, title: copy.douyin.caption },
      { anchor: FIELD_ANCHOR.topics, title: copy.field.topics },
      { anchor: `${FIELD_ANCHOR.meta}.location`, title: copy.platformField.label.location },
    ],
    copy,
    ship,
  )
}
