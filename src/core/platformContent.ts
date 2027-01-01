import type { StudioLine } from './ship.ts'

/**
 * 各平台真正出现在发布表单或读者端的内容。
 * 编辑器、MCP 字段说明、复制文本和预览共用这一份声明；平台外壳只描述展示位置。
 */
type ContentShape = 'article' | 'answer' | 'post' | 'note' | 'video'
type TitleRole = 'public' | 'question' | 'internal'

export type PublishField =
  | 'title'
  | 'body'
  | 'segments'
  | 'blocks'
  | 'images'
  | 'topics'
  | 'node'
  | 'category'
  | 'tags'
  | 'summary'
  | 'digest'
  | 'cover'
  | 'coverFile'
  | 'declaration'
  | 'websiteUrl'
  | 'sourceUrl'
  | 'price'
  | 'caption'
  | 'video'
  | 'location'

export type PublishRequirement = Extract<PublishField, 'title' | 'body' | 'blocks' | 'images' | 'cover' | 'video'>

export type PreviewScene =
  | 'detail'
  | 'feed'
  | 'messages'
  | 'home'
  | 'body'
  | 'share'
  | 'node-list'

type CoverSpec = {
  /** 封面上传框的 CSS aspect-ratio，例如 '4 / 3'。 */
  ratio: string
  /** 建议像素，例如 '1600×1200'。 */
  pixels: string
}

export type PlatformContentProfile = {
  shape: ContentShape
  titleRole: TitleRole
  fields: readonly PublishField[]
  required: readonly PublishRequirement[]
  previewScenes: readonly PreviewScene[]
  /** 封面规格；未声明时上传框按 16 / 9 显示，不显示规格提示。 */
  cover?: CoverSpec
}

export const PLATFORM_CONTENT = {
  wechat: {
    shape: 'article',
    titleRole: 'public',
    fields: ['title', 'blocks', 'digest', 'sourceUrl', 'cover'],
    required: ['title', 'blocks', 'cover'],
    previewScenes: ['messages', 'home', 'body', 'share'],
    cover: { ratio: '2.35 / 1', pixels: '900×383' },
  },
  xiaohongshu: {
    shape: 'note',
    titleRole: 'public',
    fields: ['title', 'body', 'images', 'topics'],
    required: ['title', 'body', 'images'],
    previewScenes: ['detail', 'feed'],
  },
  'wechat-pic': {
    shape: 'note',
    titleRole: 'public',
    fields: ['title', 'body', 'images'],
    required: ['title', 'body', 'images'],
    previewScenes: ['detail', 'feed'],
  },
  x: {
    shape: 'post',
    titleRole: 'internal',
    fields: ['body', 'images'],
    required: ['body'],
    previewScenes: ['detail', 'feed'],
  },
  weibo: {
    shape: 'post',
    titleRole: 'internal',
    fields: ['body', 'images'],
    required: ['body'],
    previewScenes: ['detail', 'feed'],
  },
  threads: {
    shape: 'post',
    titleRole: 'internal',
    fields: ['body', 'images'],
    required: ['body'],
    previewScenes: ['detail', 'feed'],
  },
  bluesky: {
    shape: 'post',
    titleRole: 'internal',
    fields: ['body', 'images'],
    required: ['body'],
    previewScenes: ['detail', 'feed'],
  },
  mastodon: {
    shape: 'post',
    titleRole: 'internal',
    fields: ['body', 'images'],
    required: ['body'],
    previewScenes: ['detail', 'feed'],
  },
  jike: {
    shape: 'post',
    titleRole: 'internal',
    fields: ['body', 'segments'],
    required: ['body'],
    previewScenes: ['detail', 'feed'],
  },
  zhihu: {
    shape: 'answer',
    titleRole: 'question',
    fields: ['title', 'blocks'],
    required: ['title', 'blocks'],
    previewScenes: ['detail', 'feed'],
  },
  sspai: {
    shape: 'article',
    titleRole: 'public',
    fields: ['title', 'blocks', 'coverFile', 'tags', 'summary', 'declaration'],
    required: ['title', 'blocks'],
    previewScenes: ['detail', 'feed'],
    cover: { ratio: '4 / 3', pixels: '1600×1200' },
  },
  v2ex: {
    shape: 'article',
    titleRole: 'public',
    fields: ['title', 'blocks', 'node'],
    required: ['title', 'blocks'],
    previewScenes: ['detail', 'node-list'],
  },
  juejin: {
    shape: 'article',
    titleRole: 'public',
    fields: ['title', 'blocks', 'category', 'tags', 'summary', 'coverFile'],
    required: ['title', 'blocks'],
    previewScenes: ['detail', 'feed'],
    cover: { ratio: '16 / 9', pixels: '1303×734' },
  },
  appinn: {
    shape: 'article',
    titleRole: 'public',
    fields: ['title', 'blocks', 'category', 'tags', 'summary', 'websiteUrl', 'price'],
    required: ['title', 'blocks'],
    previewScenes: ['detail', 'feed'],
  },
  douyin: {
    shape: 'video',
    titleRole: 'public',
    fields: ['title', 'caption', 'video', 'cover', 'topics', 'location'],
    required: ['video'],
    previewScenes: ['detail', 'feed'],
  },
  'wechat-channels': {
    shape: 'video',
    titleRole: 'public',
    fields: ['title', 'caption', 'video', 'cover', 'topics', 'location'],
    required: ['video'],
    previewScenes: ['detail', 'feed'],
  },
} as const satisfies Record<StudioLine, PlatformContentProfile>

export function platformContent(channel: string): PlatformContentProfile | null {
  return (PLATFORM_CONTENT as Record<string, PlatformContentProfile>)[channel] ?? null
}

/** 未声明封面规格的平台沿用默认比例。 */
const DEFAULT_COVER_RATIO = '16 / 9'

export function coverRatio(channel: string): string {
  return platformContent(channel)?.cover?.ratio ?? DEFAULT_COVER_RATIO
}

/** 封面名称下方的规格提示：比例和建议像素各占一行；未声明规格的平台不显示提示。 */
export function coverHint(channel: string): string | undefined {
  const cover = platformContent(channel)?.cover
  return cover ? `${cover.ratio.replace(/\s*\/\s*/g, ':')}\n${cover.pixels}` : undefined
}

export function hasPublishField(channel: string, field: PublishField): boolean {
  return platformContent(channel)?.fields.includes(field) ?? false
}

/** 管理名称只用于稿件列表；公开标题和知乎问题会进入发布文本。 */
export function publicTitle(channel: string, title: string): string {
  return platformContent(channel)?.titleRole === 'internal' ? '' : title.trim()
}

export type PublishTextMeta = {
  node?: string
  category?: string
  tags?: readonly string[]
  summary?: string
  declaration?: string
  websiteUrl?: string
  price?: string
  location?: string
}

/** 网页复制、MCP 导出和视频文案共用；原始 JSON 里不属于当前平台的元数据不会进入文本。 */
export function composePublishText(input: {
  channel: string
  title: string
  body: string
  topics?: readonly string[]
  meta?: PublishTextMeta
  formatTopics?: (topics: readonly string[]) => string
  formatDeclaration?: (value: string) => string
}): string {
  const parts = [publicTitle(input.channel, input.title), input.body.trim()].filter(Boolean)
  if (input.topics?.length && hasPublishField(input.channel, 'topics')) {
    const topics = (input.formatTopics ?? formatTopicList)(input.topics)
    if (topics) parts.push(topics)
  }
  const meta = input.meta
  if (!meta) return parts.join('\n\n')
  const textField = (field: PublishField) => {
    if (!hasPublishField(input.channel, field)) return ''
    const value = meta[field as keyof PublishTextMeta]
    return typeof value === 'string' ? value.trim() : ''
  }
  const node = textField('node')
  if (node) parts.push(`节点：${node}`)
  const category = textField('category')
  if (category) parts.push(`分类：${category}`)
  if (hasPublishField(input.channel, 'tags') && meta.tags?.length) {
    parts.push(meta.tags.map((tag) => `#${tag}`).join(' '))
  }
  const declaration = textField('declaration')
  if (declaration && declaration !== 'none') {
    const label = (input.formatDeclaration ?? declarationLabel)(declaration)
    if (label) parts.push(label)
  }
  const websiteUrl = textField('websiteUrl')
  if (websiteUrl) parts.push(websiteUrl)
  const price = textField('price')
  if (price) parts.push(price)
  const summary = textField('summary')
  if (summary) parts.push(summary)
  const location = textField('location')
  if (location) parts.push(location)
  return parts.join('\n\n')
}

export function formatTopicList(topics: readonly string[]): string {
  return topics.map((topic) => topic.startsWith('#') ? topic : `#${topic}`).join(' ')
}

export const DECLARATION_OPTIONS = [
  { value: 'none', label: '无利益相关' },
  { value: 'direct-interest', label: '存在直接利益关系' },
  { value: 'provided-product', label: '厂商提供产品或服务' },
  { value: 'marketing', label: '营销推广' },
] as const

function declarationLabel(value: string): string {
  return DECLARATION_OPTIONS.find((option) => option.value === value)?.label ?? ''
}
