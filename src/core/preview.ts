import type { Block, FigureRecord } from './blocks.ts'
import { lintPattern } from './lint.ts'

export const HEAD_TITLE = 'head.title'
export const HEAD_DIGEST = 'head.digest'
export const HEAD_COVER = 'head.cover'

/** 预览场景切换时跨场景共享的角色；组件用 data-preview-role 标记，过渡时同名变形。 */
export const PREVIEW_ROLE = {
  surface: 'surface',
  cover: 'cover',
  title: 'title',
  avatar: 'avatar',
  author: 'author',
  meta: 'meta',
  digest: 'digest',
  body: 'body',
} as const

export type PreviewRole = (typeof PREVIEW_ROLE)[keyof typeof PREVIEW_ROLE]

/** 微信四个场景的配对表：账号名和日期在主页↔正文会反向横穿，保留为单侧淡入淡出。 */
export const WECHAT_PAIR_ROLES: Record<string, readonly PreviewRole[]> = {
  'home|messages': ['surface', 'avatar', 'author', 'cover', 'title'],
  'body|home': ['surface', 'cover', 'title'],
  'body|messages': ['surface', 'cover', 'title'],
  'body|share': ['surface', 'cover', 'title', 'author', 'digest'],
  'messages|share': ['surface', 'cover', 'title', 'digest'],
  'home|share': ['surface', 'cover', 'title', 'digest'],
}

/** 其余平台按形态分组，每组 4–5 个共享角色：容器、媒体/正文、标题、身份、元信息。 */
export const PLATFORM_ROLE_SETS: Record<string, readonly PreviewRole[]> = {
  xiaohongshu: ['surface', 'cover', 'title', 'avatar', 'author'],
  'wechat-pic': ['surface', 'cover', 'title', 'avatar', 'author'],
  x: ['surface', 'body', 'avatar', 'author', 'meta'],
  weibo: ['surface', 'body', 'avatar', 'author', 'meta'],
  threads: ['surface', 'body', 'avatar', 'author', 'meta'],
  bluesky: ['surface', 'body', 'avatar', 'author', 'meta'],
  mastodon: ['surface', 'body', 'avatar', 'author', 'meta'],
  jike: ['surface', 'body', 'avatar', 'author', 'meta'],
  zhihu: ['surface', 'cover', 'title', 'avatar', 'author'],
  sspai: ['surface', 'cover', 'title', 'avatar', 'author'],
  juejin: ['surface', 'cover', 'title', 'digest', 'author'],
  appinn: ['surface', 'cover', 'title', 'digest', 'meta'],
  v2ex: ['surface', 'title', 'avatar', 'author', 'meta'],
  douyin: ['surface', 'title', 'avatar', 'author', 'body'],
  'wechat-channels': ['surface', 'title', 'avatar', 'author', 'body'],
}

const DEFAULT_ROLES: readonly PreviewRole[] = ['surface', 'cover', 'title', 'avatar', 'author']

function pairKey(a: string, b: string): string {
  return [a, b].sort().join('|')
}

export function previewRolesFor(platform: string, from = '', to = ''): readonly PreviewRole[] {
  if (platform === 'wechat') return WECHAT_PAIR_ROLES[pairKey(from, to)] ?? ['surface', 'cover', 'title']
  return PLATFORM_ROLE_SETS[platform] ?? DEFAULT_ROLES
}

/** 共享角色中心位移超过该像素值时，过渡切到远距档。 */
export const PREVIEW_FAR_DISTANCE = 180

export const LAYOUT_LABEL = {
  paragraph: '段落',
  section: '章节',
  heading: '小标题',
  term: '名词',
  steps: '步骤',
  quote: '引用',
  code: '代码',
  figure: '配图',
  compare: '对照',
  divider: '分割线',
} as const

export const BRICK_LABEL = {
  black: '黑砖',
  yellow: '黄砖',
  gray: '灰砖',
} as const

type LayoutKind = keyof typeof LAYOUT_LABEL

export const ROLE_LABEL = {
  scene: '场景',
  judgment: '判断',
  cost: '代价',
  termText: '释义',
  compareItem: '对照项',
  compareNote: '说明',
} as const

export type FieldMark = {
  anchor: string
  layout?: string
  placeholder?: string
}

/** 第一块章节之前的第一段。写稿仍按开篇写，页边只显示「段落」。 */
export function openingLeadIndex(blocks: Block[]): number {
  const sectionAt = blocks.findIndex((block) => block.type === 'section')
  const end = sectionAt === -1 ? blocks.length : sectionAt
  for (let index = 0; index < end; index++) {
    if (blocks[index]?.type === 'paragraph') return index
  }
  return -1
}

/** 写稿栏位。页边不显示这些词：开篇第一段仍按开篇写，黄砖上的判断句仍按判断写。 */
export function promptFieldName(block: Block, anchor: string, opening: boolean): string | undefined {
  if (block.type === 'paragraph' && block.theme === '黄砖') {
    return anchor.endsWith('.cost') ? ROLE_LABEL.cost : ROLE_LABEL.judgment
  }
  if (opening && block.type === 'paragraph') return ROLE_LABEL.scene
  return undefined
}

export function bodyFieldMarks(blocks: Block[]): FieldMark[] {
  const marks: FieldMark[] = []
  let prev: LayoutKind | undefined

  function add(anchor: string, layout?: LayoutKind) {
    const shown = layout && layout !== prev ? LAYOUT_LABEL[layout] : undefined
    const placeholder =
      layout && layout !== 'steps' && layout !== 'figure' && !shown ? LAYOUT_LABEL[layout] : undefined
    const mark: FieldMark = { anchor }
    if (shown) mark.layout = shown
    if (placeholder) mark.placeholder = placeholder
    marks.push(mark)
    prev = layout
  }

  blocks.forEach((block, index) => {
    const at = String(index)
    switch (block.type) {
      case 'section':
        add(at, 'section')
        break
      case 'term':
        add(`${at}.name`, 'term')
        add(`${at}.text`)
        break
      case 'heading':
        add(at, 'heading')
        break
      case 'paragraph':
        add(at, 'paragraph')
        if (block.theme === '黄砖') add(`${at}.cost`)
        break
      case 'quote':
        add(at, 'quote')
        break
      case 'code':
        add(at, 'code')
        break
      case 'compare':
        block.rows.forEach((_, i) => {
          add(`${at}.r${i}l`, i === 0 ? 'compare' : undefined)
          add(`${at}.r${i}r`)
        })
        break
      case 'figure':
        add(at, 'figure')
        break
      case 'divider':
        add(at, 'divider')
        break
      case 'steps':
        block.items.forEach((_, i) => add(`${at}.i${i}`, 'steps'))
        break
    }
  })
  return marks
}

export function writeFieldName(kind: string): string {
  return kind.startsWith('步骤') ? '步骤' : kind
}

const WRITE_FIELD_PREFERENCE_KEYS: Record<string, string> = {
  [LAYOUT_LABEL.paragraph]: 'body.paragraph',
  [LAYOUT_LABEL.section]: 'body.section',
  [LAYOUT_LABEL.heading]: 'body.heading',
  [LAYOUT_LABEL.term]: 'body.term-name',
  [LAYOUT_LABEL.steps]: 'body.steps',
  [LAYOUT_LABEL.quote]: 'body.quote',
  [LAYOUT_LABEL.code]: 'body.code',
  [LAYOUT_LABEL.compare]: 'body.compare',
  [LAYOUT_LABEL.divider]: 'body.divider',
  [ROLE_LABEL.scene]: 'body.scene',
  [ROLE_LABEL.judgment]: 'body.judgment',
  [ROLE_LABEL.cost]: 'body.cost',
  [ROLE_LABEL.termText]: 'body.term-text',
  [ROLE_LABEL.compareItem]: 'body.compare-item',
  [ROLE_LABEL.compareNote]: 'body.compare-note',
}

export function writeFieldPreferenceKey(kind: string): string {
  const normalized = kind.startsWith('步骤') ? LAYOUT_LABEL.steps : kind
  const key = WRITE_FIELD_PREFERENCE_KEYS[normalized]
  if (!key) throw new Error(`无法识别写作字段类型：${kind}`)
  return key
}

function pushFigureHits(
  hits: { anchor: string; kind: string; text: string }[],
  anchor: string,
  figure: FigureRecord,
) {
  if (figure.file === '') {
    hits.push({ anchor: `${anchor}.title`, kind: LAYOUT_LABEL.figure, text: figure.title })
    hits.push({ anchor: `${anchor}.script`, kind: LAYOUT_LABEL.figure, text: figure.script })
    return
  }
  hits.push({ anchor, kind: LAYOUT_LABEL.figure, text: figure.title })
  if (figure.caption.trim()) hits.push({ anchor: `${anchor}.caption`, kind: LAYOUT_LABEL.figure, text: figure.caption })
}

export function fieldHits(blocks: Block[]): { anchor: string; kind: string; text: string }[] {
  const hits: { anchor: string; kind: string; text: string }[] = []
  blocks.forEach((block, index) => {
    const at = String(index)
    switch (block.type) {
      case 'section':
        hits.push({ anchor: at, kind: LAYOUT_LABEL.section, text: block.title })
        break
      case 'term':
        hits.push(
          { anchor: `${at}.name`, kind: LAYOUT_LABEL.term, text: block.name },
          { anchor: `${at}.text`, kind: ROLE_LABEL.termText, text: block.text },
        )
        break
      case 'heading':
        hits.push({ anchor: at, kind: LAYOUT_LABEL.heading, text: block.text })
        break
      case 'paragraph':
        hits.push({ anchor: at, kind: LAYOUT_LABEL.paragraph, text: block.text })
        if (block.theme === '黄砖') {
          hits.push({ anchor: `${at}.cost`, kind: ROLE_LABEL.cost, text: block.cost ?? '' })
        }
        break
      case 'quote':
        hits.push({ anchor: at, kind: LAYOUT_LABEL.quote, text: block.text })
        break
      case 'code':
        hits.push({ anchor: at, kind: LAYOUT_LABEL.code, text: block.text })
        break
      case 'compare':
        block.rows.forEach((row, i) => {
          hits.push(
            { anchor: `${at}.r${i}l`, kind: ROLE_LABEL.compareItem, text: row.left },
            { anchor: `${at}.r${i}r`, kind: ROLE_LABEL.compareNote, text: row.right },
          )
        })
        break
      case 'divider':
        hits.push({ anchor: at, kind: LAYOUT_LABEL.divider, text: '' })
        break
      case 'steps':
        block.items.forEach((item, i) => hits.push({ anchor: `${at}.i${i}`, kind: `步骤 ${i + 1}`, text: item }))
        break
      case 'figure':
        pushFigureHits(hits, at, block)
        break
    }
  })
  return hits
}

export function neighborHits(
  hits: { anchor: string; kind: string; text: string }[],
  anchor: string,
): { before?: string; after?: string } {
  const at = hits.findIndex((hit) => hit.anchor === anchor)
  if (at < 0) return {}
  function nearest(from: number, step: number): string {
    for (let i = from; i >= 0 && i < hits.length; i += step) {
      const hit = hits[i]
      if (!hit || hit.kind === LAYOUT_LABEL.figure) continue
      const text = hit.text.trim()
      if (text) return text
    }
    return ''
  }
  const before = nearest(at - 1, -1)
  const after = nearest(at + 1, 1)
  return {
    ...(before ? { before } : {}),
    ...(after ? { after } : {}),
  }
}

export function fieldAnchor(blocks: Block[], index: number): string {
  const prefix = String(index)
  const hit = fieldHits(blocks).find((item) => item.anchor === prefix || item.anchor.startsWith(`${prefix}.`))
  return hit?.anchor ?? prefix
}

export function issueAnchor(
  issue: { code: string; re?: string },
  article: { title: string; digest: string; blocks: Block[] },
): string | undefined {
  const pattern = issue.re ? new RegExp(issue.re) : lintPattern(issue.code)
  if (!pattern) return undefined
  if (pattern.test(article.title)) return HEAD_TITLE
  if (pattern.test(article.digest)) return HEAD_DIGEST
  return fieldHits(article.blocks).find((hit) => pattern.test(hit.text))?.anchor
}
