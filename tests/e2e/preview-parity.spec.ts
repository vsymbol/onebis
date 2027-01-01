import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { expect, test, type Locator, type Page } from '@playwright/test'
import { copyZh } from '../../web/src/lib/copy/zh.ts'
import {
  PLATFORM_CONTENT,
  hasPublishField,
  type PlatformContentProfile,
  type PreviewScene,
  type PublishField,
} from '../../src/core/platformContent.ts'
import { settleLaunch, settleLayout } from './motion.ts'
import { e2eOrigin } from './origin.ts'

const FIXED_TIME = '2026-12-04T12:00:00+08:00'
const PUBLISHED_TIME = '2026-11-20T09:30:00+08:00'
const TITLE = '预览矩阵验收标题'
const BODY = '预览矩阵正文：核对跨平台排版、长句换行与内容层次。'
const CAPTION = '预览矩阵发布说明：这是一段独立的视频文案。'
const SUMMARY = '预览矩阵摘要：用一句话说明这篇内容。'
const DIGEST = '预览矩阵转发摘要：核对分享卡片中的摘要。'
const LONG_BODY = '长文本验收：这一段用于核对连续中文在窄栏中的换行、截断和操作区位置。'.repeat(18)
const ZHIHU_LONG_BODY = LONG_BODY.repeat(2)
const DECLARATION = '厂商提供产品或服务'
const WEBSITE_URL = 'https://example.com/parity'
const PRICE = '免费'
const TOPIC = '效率'
const CHANNELS_STATS = { capturedAt: '2026-12-04', metrics: { like: 514, share: 1410, love: 399, comment: 39, friendFollow: 6 } }
const LOCATION = '杭州'
const NODE = '程序员'
const FEEDBACK_COPY = {
  comment: copyZh.platformPreview.commentFeedback,
  repost: copyZh.platformPreview.repostFeedback,
  share: copyZh.platformPreview.shareFeedback,
  preview: copyZh.platformPreview.previewOnlyFeedback,
}
const VIDEO_PATH = path.resolve(import.meta.dirname, '../fixtures/preview-video.webm')
const LANDSCAPE_VIDEO_PATH = path.resolve(import.meta.dirname, '../fixtures/preview-video-landscape.webm')

type WebBlockMetric = { fontSize: number; lineHeight: number; marginTop?: number; marginBottom?: number; paddingTop?: number; paddingBottom?: number }

type WebGeometryBaseline = {
  rootWidth: number
  titleWidth?: number
  titleFontSize: number
  titleLineHeight: number
  titleFontWeight?: number
  bodyFontSize?: number
  bodyLineHeight?: number
  coverWidth?: number
  coverHeight?: number
  typography?: { p?: WebBlockMetric; h3?: WebBlockMetric; figure?: WebBlockMetric; caption?: WebBlockMetric }
}

// 宽屏桌面预览（屏幕宽度 >1100px）按真实站点的桌面文章规格核对。
const WEB_GEOMETRY: Record<string, Partial<Record<PreviewScene, WebGeometryBaseline>>> = {
  sspai: {
    detail: {
      rootWidth: 728,
      titleWidth: 680,
      titleFontSize: 38,
      titleLineHeight: 53.2,
      bodyFontSize: 17,
      bodyLineHeight: 30.6,
      typography: {
        p: { fontSize: 17, lineHeight: 30.6, marginBottom: 32 },
        h3: { fontSize: 24, lineHeight: 33.6, paddingTop: 16, marginBottom: 32 },
        figure: { fontSize: 17, lineHeight: 30.6, marginTop: 0, marginBottom: 32 },
        caption: { fontSize: 13, lineHeight: 23.4, marginTop: 8 },
      },
    },
    feed: { rootWidth: 520, titleFontSize: 20, titleLineHeight: 34, coverWidth: 166, coverHeight: 124 },
  },
  v2ex: {
    detail: {
      rootWidth: 770,
      titleWidth: 750,
      titleFontSize: 24,
      titleLineHeight: 36,
      bodyFontSize: 15,
      bodyLineHeight: 22.5,
      typography: {
        p: { fontSize: 15, lineHeight: 22.5, marginBottom: 14 },
        h3: { fontSize: 15, lineHeight: 21.75, marginTop: 0, marginBottom: 8 },
        caption: { fontSize: 13, lineHeight: 18.85, marginTop: 8 },
      },
    },
    'node-list': { rootWidth: 770, titleFontSize: 16, titleLineHeight: 20.8 },
  },
  juejin: {
    detail: {
      rootWidth: 820,
      titleWidth: 756,
      titleFontSize: 32,
      titleLineHeight: 41.92,
      bodyFontSize: 16,
      bodyLineHeight: 28,
      typography: {
        p: { fontSize: 16, lineHeight: 28, marginBottom: 22 },
        h3: { fontSize: 20, lineHeight: 28, marginBottom: 10, paddingBottom: 5 },
      },
    },
    feed: { rootWidth: 720, titleFontSize: 16, titleLineHeight: 24, coverWidth: 110, coverHeight: 74 },
  },
  appinn: {
    detail: {
      rootWidth: 806,
      titleWidth: 806,
      titleFontSize: 35,
      titleLineHeight: 49,
      bodyFontSize: 18,
      bodyLineHeight: 27,
      typography: {
        p: { fontSize: 18, lineHeight: 27, marginBottom: 25 },
        h3: { fontSize: 20, lineHeight: 28, marginBottom: 15 },
      },
    },
    feed: { rootWidth: 806, titleFontSize: 22, titleLineHeight: 30.8, coverWidth: 300, coverHeight: 200 },
  },
}

// 窄右栏预览（1716 视口下屏幕宽 406px）按真实站点移动断点核对：少数派 767、掘金 600、小众软件 480。
const WEB_NARROW_GEOMETRY: Record<string, Partial<Record<PreviewScene, WebGeometryBaseline>>> = {
  sspai: {
    detail: {
      rootWidth: 406,
      titleFontSize: 28,
      titleLineHeight: 39.2,
      titleFontWeight: 500,
      bodyFontSize: 15,
      bodyLineHeight: 27,
      coverWidth: 406,
      coverHeight: 304.5,
      typography: {
        p: { fontSize: 15, lineHeight: 27, marginBottom: 24 },
        h3: { fontSize: 20, lineHeight: 28, marginBottom: 24 },
        figure: { fontSize: 15, lineHeight: 27, marginTop: 24, marginBottom: 24 },
      },
    },
    feed: { rootWidth: 382, titleFontSize: 18, titleLineHeight: 28, coverWidth: 104, coverHeight: 78 },
  },
  v2ex: {
    detail: {
      rootWidth: 406,
      titleFontSize: 24,
      titleLineHeight: 36,
      bodyFontSize: 15,
      bodyLineHeight: 22.5,
      typography: {
        p: { fontSize: 15, lineHeight: 22.5, marginBottom: 14 },
        h3: { fontSize: 15, lineHeight: 21.75, marginTop: 0, marginBottom: 8 },
      },
    },
    'node-list': { rootWidth: 406, titleFontSize: 15, titleLineHeight: 20.8 },
  },
  juejin: {
    detail: {
      rootWidth: 406,
      titleFontSize: 24,
      titleLineHeight: 31.44,
      bodyFontSize: 16,
      bodyLineHeight: 28,
      typography: {
        p: { fontSize: 16, lineHeight: 28, marginBottom: 10 },
        h3: { fontSize: 20, lineHeight: 28, marginBottom: 10, paddingBottom: 5 },
      },
    },
    feed: { rootWidth: 406, titleFontSize: 16, titleLineHeight: 24, coverWidth: 104, coverHeight: 78 },
  },
  appinn: {
    detail: {
      rootWidth: 406,
      titleFontSize: 20,
      titleLineHeight: 28,
      bodyFontSize: 18,
      bodyLineHeight: 27,
      typography: {
        p: { fontSize: 18, lineHeight: 27, marginBottom: 25 },
        h3: { fontSize: 20, lineHeight: 28, marginBottom: 15 },
      },
    },
    feed: { rootWidth: 406, titleFontSize: 22, titleLineHeight: 30.8, coverWidth: 370, coverHeight: 246.7 },
  },
}

type WebGeometry = {
  rootWidth: number
  title?: { width: number; height: number; fontSize: number; lineHeight: number; fontWeight: number }
  body?: { width: number; height: number; fontSize: number; lineHeight: number }
  cover?: { width: number; height: number; fontSize: number; lineHeight: number }
  p?: WebBlockMetric
  h3?: WebBlockMetric
  figure?: WebBlockMetric
  caption?: WebBlockMetric
}

async function readWebGeometry(root: Locator): Promise<WebGeometry> {
  return root.evaluate((element) => {
    const title = element.querySelector<HTMLElement>('.platform-title')
    const body = element.querySelector<HTMLElement>('.outbox-block-body')
    const cover = element.querySelector<HTMLElement>('.platform-feed-cover, .article-cover')
    const read = (node: HTMLElement | null) => {
      if (!node) return undefined
      const style = getComputedStyle(node)
      const rect = node.getBoundingClientRect()
      return { width: rect.width, height: rect.height, fontSize: Number.parseFloat(style.fontSize), lineHeight: Number.parseFloat(style.lineHeight) }
    }
    const readBlock = (selector: string) => {
      const node = element.querySelector<HTMLElement>(selector)
      if (!node) return undefined
      const style = getComputedStyle(node)
      return {
        fontSize: Number.parseFloat(style.fontSize),
        lineHeight: Number.parseFloat(style.lineHeight),
        marginTop: Number.parseFloat(style.marginTop),
        marginBottom: Number.parseFloat(style.marginBottom),
        paddingTop: Number.parseFloat(style.paddingTop),
        paddingBottom: Number.parseFloat(style.paddingBottom),
      }
    }
    return {
      rootWidth: element.getBoundingClientRect().width,
      title: title ? { ...read(title)!, fontWeight: Number(getComputedStyle(title).fontWeight) } : undefined,
      body: read(body),
      cover: read(cover),
      p: readBlock('.outbox-block-body > p'),
      h3: readBlock('.outbox-block-body h3'),
      figure: readBlock('.outbox-block-body figure'),
      caption: readBlock('.outbox-block-body figcaption'),
    }
  })
}

function expectWebGeometry(geometry: WebGeometry, expected: WebGeometryBaseline, label: string): void {
  const assertMetric = (actual: number | undefined, target: number, field: string) => {
    expect(actual, `${label} ${field}`).toBeDefined()
    expect(Math.abs((actual ?? 0) - target), `${label} ${field}：实际 ${actual}，目标 ${target}`).toBeLessThanOrEqual(2)
  }
  const assertBlock = (actual: WebBlockMetric | undefined, target: WebBlockMetric | undefined, field: string) => {
    if (!target) return
    assertMetric(actual?.fontSize, target.fontSize, `${field}字号`)
    assertMetric(actual?.lineHeight, target.lineHeight, `${field}行高`)
    if (target.marginTop !== undefined) assertMetric(actual?.marginTop, target.marginTop, `${field}上间距`)
    if (target.marginBottom !== undefined) assertMetric(actual?.marginBottom, target.marginBottom, `${field}下间距`)
    if (target.paddingTop !== undefined) assertMetric(actual?.paddingTop, target.paddingTop, `${field}上内边距`)
    if (target.paddingBottom !== undefined) assertMetric(actual?.paddingBottom, target.paddingBottom, `${field}下内边距`)
  }
  expect(geometry.rootWidth, `${label} 内容栏宽度`).toBeCloseTo(expected.rootWidth, 0)
  if (expected.titleWidth !== undefined) assertMetric(geometry.title?.width, expected.titleWidth, '标题宽度')
  assertMetric(geometry.title?.fontSize, expected.titleFontSize, '标题字号')
  assertMetric(geometry.title?.lineHeight, expected.titleLineHeight, '标题行高')
  if (expected.titleFontWeight !== undefined) assertMetric(geometry.title?.fontWeight, expected.titleFontWeight, '标题字重')
  if (expected.bodyFontSize !== undefined) assertMetric(geometry.body?.fontSize, expected.bodyFontSize, '正文字号')
  if (expected.bodyLineHeight !== undefined) assertMetric(geometry.body?.lineHeight, expected.bodyLineHeight, '正文行高')
  if (expected.coverWidth !== undefined) assertMetric(geometry.cover?.width, expected.coverWidth, '封面宽度')
  if (expected.coverHeight !== undefined) assertMetric(geometry.cover?.height, expected.coverHeight, '封面高度')
  assertBlock(geometry.p, expected.typography?.p, '段落')
  assertBlock(geometry.h3, expected.typography?.h3, '三级标题')
  assertBlock(geometry.figure, expected.typography?.figure, '配图')
  assertBlock(geometry.caption, expected.typography?.caption, '图注')
}

const IMAGE_PATH = path.resolve(import.meta.dirname, '../../examples/xiaohongshu/items/01/assets/01-1.png')
const EVIDENCE_ROOT = path.resolve(import.meta.dirname, '../../.tmp/parity/actual')
const GEOMETRY_PATH = path.join(EVIDENCE_ROOT, 'geometry.json')
const CAPTURE_SCREENSHOTS = process.env.PREVIEW_PARITY_EVIDENCE === '1'
const IMAGE_BUFFER = readFileSync(IMAGE_PATH)
const VIDEO_BUFFER = readFileSync(VIDEO_PATH)

type Line = string
type Field = PublishField

type PatchResult = {
  ok: boolean
  status: number
  revision: string
  error: string
}

const NATIVE_COMPARED_SCENES = new Set(['zhihu/detail', 'zhihu/feed', 'xiaohongshu/detail', 'xiaohongshu/feed', 'weibo/detail', 'weibo/feed', 'x/detail', 'x/feed', 'jike/feed', 'douyin/detail', 'douyin/feed', 'wechat-channels/detail', 'wechat-channels/feed'])

type SceneEvidence = {
  scene: PreviewScene
  label: string
  status: 'passed' | 'failed'
  error?: string
  screenshot?: string
  overflow?: {
    scrollWidth: number
    innerWidth: number
    documentClientWidth: number
  }
  geometry?: unknown
  webGeometry?: unknown
  webNarrowGeometry?: unknown
  desktopScreenshot?: string
  evidenceLevel?: '实测几何' | '关键节点已按真机换算比对' | '截图比例，待真机确认'
  feedbackActions?: number
}

type PlatformReport = {
  line: Line
  scenesDeclared: readonly PreviewScene[]
  id: string
  route: string
  status: 'running' | 'passed' | 'failed'
  savedFields: string[]
  warnings: string[]
  assets: Record<string, string>
  boundaryChecks: { longNarrow: number; longMobile: number; emptyNarrow: number }
  identityName?: string
  video: 'uploaded' | 'not-applicable'
  errors: string[]
  cleanup?: 'deleted' | 'failed'
  scenes: SceneEvidence[]
}

const created: { line: Line; id: string }[] = []
const reports = new Map<Line, PlatformReport>()

function apiPath(line: Line): string {
  return line === 'wechat' ? '/api/articles' : `/api/${line}`
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function reportFor(line: Line): PlatformReport {
  const report = reports.get(line)
  if (!report) throw new Error(`缺少 ${line} 的证据记录`)
  return report
}

function evidenceByScene(report: PlatformReport, scene: PreviewScene): SceneEvidence {
  const evidence = report.scenes.find((item) => item.scene === scene)
  if (!evidence) throw new Error(`缺少 ${report.line}/${scene} 的场景记录`)
  return evidence
}

function writeEvidence(): void {
  mkdirSync(EVIDENCE_ROOT, { recursive: true })
  const platforms = [...reports.values()]
  writeFileSync(GEOMETRY_PATH, `${JSON.stringify({
    fixedTime: FIXED_TIME,
    screenshotEnabled: CAPTURE_SCREENSHOTS,
    image: path.relative(path.resolve(import.meta.dirname, '../..'), IMAGE_PATH),
    videoPath: path.relative(path.resolve(import.meta.dirname, '../..'), VIDEO_PATH),
    platformCount: platforms.length,
    sceneCount: platforms.reduce((sum, platform) => sum + platform.scenes.length, 0),
    platforms,
  }, null, 2)}\n`)
}

test.use({ timezoneId: 'Asia/Shanghai', permissions: ['clipboard-read', 'clipboard-write'] })

test.beforeAll(() => {
  mkdirSync(EVIDENCE_ROOT, { recursive: true })
  rmSync(GEOMETRY_PATH, { force: true })
  for (const directory of Object.keys(PLATFORM_CONTENT)) {
    rmSync(path.join(EVIDENCE_ROOT, directory), { recursive: true, force: true })
  }
})

test.afterAll(() => {
  writeEvidence()
  const platforms = [...reports.values()]
  const passed = platforms.filter((platform) => platform.status === 'passed').map((platform) => platform.line)
  const failed = platforms.filter((platform) => platform.status !== 'passed').map((platform) => platform.line)
  console.log(`[preview-parity] platforms=${platforms.length} scenes=${platforms.reduce((sum, platform) => sum + platform.scenes.length, 0)}`)
  console.log(`[preview-parity] passed=${passed.join(',') || '(none)'}`)
  console.log(`[preview-parity] failed=${failed.join(',') || '(none)'}`)
  console.log(`[preview-parity] geometry=${GEOMETRY_PATH}`)
})

test.beforeEach(async ({ page }) => {
  await page.setViewportSize({ width: 1716, height: 1000 })
  // 固定 Date，但保留浏览器自身的计时器，避免暂停时钟后阻塞应用加载。
  await page.clock.setFixedTime(new Date(FIXED_TIME))
})

test.afterEach(async ({ request }) => {
  for (const item of created.splice(0)) {
    const response = await request.delete(`${apiPath(item.line)}/${encodeURIComponent(item.id)}`, {
      headers: { origin: e2eOrigin() },
    }).catch((error: unknown) => {
      const report = reportFor(item.line)
      report.cleanup = 'failed'
      report.warnings.push(`删除稿件请求异常：${errorText(error)}`)
      return null
    })
    const report = reportFor(item.line)
    if (response?.ok()) {
      report.cleanup = 'deleted'
    } else if (response) {
      report.cleanup = 'failed'
      report.warnings.push(`删除稿件失败：HTTP ${response.status()} ${await response.text()}`)
    }
    writeEvidence()
    expect(response?.ok(), `${item.line} 临时稿件应删除：${report.warnings.at(-1) ?? ''}`).toBe(true)
  }
})

async function createDraft(page: Page, line: Line): Promise<{ id: string; revision: string }> {
  const response = await page.request.post(apiPath(line), {
    data: {},
    headers: { origin: e2eOrigin() },
  })
  const raw = await response.text()
  expect(response.ok(), `创建 ${line} 草稿：HTTP ${response.status()} ${raw}`).toBe(true)
  const detail = JSON.parse(raw) as { id: string; revision: string }
  created.push({ line, id: detail.id })
  return detail
}

async function reliableGet(page: Page, url: string, init?: { headers?: Record<string, string> }) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const response = await page.request.get(url, init)
      if (response.ok() || attempt >= 2) return response
    } catch (error) {
      if (attempt >= 2) throw error
    }
    // 请求重试的退避间隔，不是 UI 等待。
    await delay(150)
  }
}

async function currentRevision(page: Page, line: Line, id: string): Promise<string> {
  const response = await reliableGet(page, `${apiPath(line)}/${encodeURIComponent(id)}`, {
    headers: { origin: e2eOrigin() },
  })
  const raw = await response.text()
  expect(response.ok(), `读取 ${line} 稿件修订号：HTTP ${response.status()} ${raw}`).toBe(true)
  return (JSON.parse(raw) as { revision: string }).revision
}

async function patch(
  page: Page,
  line: Line,
  id: string,
  revision: string,
  data: Record<string, unknown>,
): Promise<PatchResult> {
  const response = await page.request.patch(`${apiPath(line)}/${encodeURIComponent(id)}`, {
    data: { ...data, expectedRevision: revision },
    headers: { origin: e2eOrigin() },
  })
  const raw = await response.text()
  let payload: { revision?: string; error?: string } = {}
  try {
    payload = JSON.parse(raw) as { revision?: string; error?: string }
  } catch {
    payload = { error: raw }
  }
  return {
    ok: response.ok(),
    status: response.status(),
    revision: payload.revision ?? '',
    error: payload.error ?? raw,
  }
}

async function upload(
  page: Page,
  line: Line,
  id: string,
  kind: 'image' | 'video',
  name: string,
  buffer: Buffer,
): Promise<string> {
  const response = await page.request.post(`/api/media/${line}/${encodeURIComponent(id)}/${kind}`, {
    headers: {
      origin: e2eOrigin(),
      'content-type': kind === 'image' ? 'image/png' : 'video/webm',
      'x-file-name': encodeURIComponent(name),
    },
    data: buffer,
  })
  const raw = await response.text()
  expect(response.ok(), `上传 ${line}/${name}：HTTP ${response.status()} ${raw}`).toBe(true)
  return (JSON.parse(raw) as { file: string }).file
}

function paragraph(text: string) {
  return { type: 'paragraph', text }
}

async function seedDraft(page: Page, line: Line, id: string, initialRevision: string): Promise<void> {
  const profile = PLATFORM_CONTENT[line as keyof typeof PLATFORM_CONTENT]
  if (!profile) throw new Error(`平台声明中不存在 ${line}`)
  const report = reportFor(line)
  const fields = new Set<Field>(profile.fields)
  const has = (field: Field) => fields.has(field)

  if (!existsSync(IMAGE_PATH)) throw new Error(`测试图片不存在：${IMAGE_PATH}`)

  const needsPair = has('images') || has('segments')
  const firstImage = needsPair ? await upload(page, line, id, 'image', 'parity-one.png', IMAGE_BUFFER) : ''
  const secondImage = needsPair ? await upload(page, line, id, 'image', 'parity-two.png', IMAGE_BUFFER) : ''
  const coverImage = has('cover') || has('coverFile')
    ? await upload(page, line, id, 'image', 'parity-cover.png', IMAGE_BUFFER)
    : ''
  const inlineImage = has('blocks')
    ? await upload(page, line, id, 'image', 'parity-inline.png', IMAGE_BUFFER)
    : ''
  report.assets = { firstImage, secondImage, coverImage, inlineImage }

  let videoFile = ''
  if (has('video')) {
    videoFile = await upload(page, line, id, 'video', 'parity-video.webm', VIDEO_BUFFER)
    report.video = 'uploaded'
    report.assets.video = videoFile
  }

  const category = line === 'juejin' ? '前端' : '效率'
  const blocks = has('blocks')
    ? [
        { type: 'heading', text: '矩阵小节' },
        paragraph(BODY),
        { type: 'figure', file: inlineImage, script: '', caption: '矩阵配图图注' },
        {
          type: 'code',
          language: 'ts',
          text: 'const parity = true\nconst lines = Array.from({ length: 10 }, (_, index) => index)\nconsole.log(parity, lines)',
        },
      ]
    : undefined

  const values: Record<string, unknown> = {
    title: TITLE,
    // 即刻的正文只能放在 segments，不能同时提交 body。
    body: has('body') && !has('segments') ? BODY : undefined,
    blocks,
    segments: has('segments')
      ? [
          { type: 'text', text: BODY },
          { type: 'topic', topic: TOPIC },
          { type: 'image', file: firstImage },
          { type: 'image', file: secondImage },
        ]
      : undefined,
    images: has('images') ? [firstImage, secondImage] : undefined,
    topics: has('topics') ? [TOPIC] : undefined,
    node: has('node') ? NODE : undefined,
    category: has('category') ? category : undefined,
    tags: has('tags') ? ['React', '效率'] : undefined,
    summary: has('summary') ? SUMMARY : undefined,
    digest: has('digest') ? DIGEST : undefined,
    declaration: has('declaration') ? 'provided-product' : undefined,
    websiteUrl: has('websiteUrl') ? WEBSITE_URL : undefined,
    price: has('price') ? PRICE : undefined,
    sourceUrl: has('sourceUrl') ? WEBSITE_URL : undefined,
    caption: has('caption') ? CAPTION : undefined,
    location: has('location') ? LOCATION : undefined,
    video: has('video') ? videoFile : undefined,
    coverFile: has('coverFile') ? coverImage : undefined,
    cover: has('cover') ? (line === 'wechat' ? { art: coverImage } : coverImage) : undefined,
  }

  const data = Object.fromEntries(
    Object.entries(values).filter(([field, value]) => has(field as Field) && value !== undefined),
  )
  const saved = await patch(page, line, id, initialRevision, data)
  if (!saved.ok) {
    throw new Error(`${line} 测试稿件保存失败：HTTP ${saved.status} ${saved.error}`)
  }
  report.savedFields = Object.keys(data)

  for (const required of profile.required) {
    const supplied = required === 'body' && has('segments')
      ? Array.isArray(data.segments) && data.segments.some((segment) => segment.type === 'text' && segment.text === BODY)
      : report.savedFields.includes(required)
    if (!supplied) {
      throw new Error(`${line} 声明的必需字段 ${required} 没有写入测试数据`)
    }
  }

  const read = await reliableGet(page, `${apiPath(line)}/${encodeURIComponent(id)}`, {
    headers: { origin: e2eOrigin() },
  })
  const raw = await read.text()
  expect(read.ok(), `${line} 读取保存后的稿件：HTTP ${read.status()} ${raw}`).toBe(true)
  const stored = JSON.parse(raw) as Record<string, unknown>
  for (const field of report.savedFields) {
    if (line === 'wechat' && field === 'cover') {
      expect(stored.cover, `${line}.cover 应保留封面文件`).toMatchObject({ art: (data.cover as { art: string }).art })
    } else if (['blocks', 'segments', 'images', 'topics', 'tags'].includes(field)) {
      expect(stored[field], `${line}.${field} 应保留保存后的结构`).toEqual(data[field])
    } else {
      expect(stored[field], `${line}.${field} 应保留保存后的值`).toEqual(data[field])
    }
  }
}

function routeFor(line: Line, shape: string, id: string): string {
  const collection = shape === 'post'
    ? 'posts'
    : shape === 'note'
      ? 'notes'
      : shape === 'video'
        ? 'films'
        : 'articles'
  return `/${line}/${collection}/${encodeURIComponent(id)}`
}

function sceneLabel(scene: PreviewScene): string {
  const labels: Record<PreviewScene, string> = {
    detail: '详情',
    feed: '信息流',
    messages: '消息列表',
    home: '公众号主页',
    body: '正文',
    share: '转发卡片',
    'node-list': '节点列表',
  }
  return labels[scene]
}

function sceneRoot(page: Page, line: Line, scene: PreviewScene): Locator {
  if (line === 'wechat') {
    if (scene === 'messages') return page.locator('#desk-preview .feed-card:visible')
    if (scene === 'home') return page.locator('#desk-preview .wechat-home-scene:visible')
    if (scene === 'share') return page.locator('#desk-preview .share-card:visible')
    return page.locator('#desk-preview .preview-stage:has(.phone.preview-article):visible')
  }
  return page.locator(`#desk-preview [data-platform="${line}"][data-preview-scene="${scene}"]:visible`)
}

function sceneContainer(page: Page, line: Line, scene: PreviewScene): Locator {
  return page.locator('#desk-preview .preview-scene:visible').filter({
    has: page.locator(`[data-platform="${line}"][data-preview-scene="${scene}"]`),
  }).first()
}

async function waitForSceneMedia(root: Locator): Promise<void> {
  // 账号头像属于平台资料，缺失时由几何记录保留；这里只等待本稿图片。
  const contentImages = root.locator([
    'img[data-preview]',
    'img.film-video',
    '.image-carousel-slide img',
    '.post-image-grid img',
  ].join(', '))
  await expect.poll(() => contentImages.evaluateAll((images) => images.every((node) => {
    const image = node as HTMLImageElement
    return image.complete && image.naturalWidth > 0
  })), { timeout: 15_000 }).toBe(true)

  const videos = root.locator('video')
  await expect.poll(() => videos.evaluateAll((nodes) => nodes.every((node) => {
    return (node as HTMLVideoElement).readyState >= 1
  })), { timeout: 15_000 }).toBe(true)
}

async function selectScene(page: Page, line: Line, scene: PreviewScene): Promise<Locator> {
  const toggle = page.getByRole('button', { name: '预览', exact: true })
  if (await toggle.count() && await toggle.first().isVisible() && await toggle.first().getAttribute('aria-expanded') !== 'true') {
    await toggle.first().click()
  }
  const preview = page.locator('#desk-preview')
  await expect.poll(() => preview.evaluate((node: HTMLElement) => {
    const transform = getComputedStyle(node).transform
    if (transform === 'none') return true
    const matrix = new DOMMatrixReadOnly(transform)
    return Math.abs(matrix.m41) < 0.5
  })).toBe(true)
  const button = page.locator('.outbox-scene-switch').getByRole('button', {
    name: sceneLabel(scene),
    exact: true,
  })
  await expect(button).toBeVisible({ timeout: 15_000 })
  if (await button.getAttribute('aria-current') !== 'page') await button.click()
  await expect(button).toHaveAttribute('aria-current', 'page')
  await expect(page.locator('.is-preview-morph')).toHaveCount(0, { timeout: 15_000 })
  const root = sceneRoot(page, line, scene).first()
  await expect(root).toBeVisible({ timeout: 15_000 })
  return root
}

const DOCK_SELECTORS: Record<string, string> = {
  wechat: '.wechat-article-actions',
  zhihu: '.zhihu-detail-actions',
  xiaohongshu: '.note-detail-actions',
  weibo: '.weibo-detail-dock',
}

async function expectDockAtBottom(line: string, root: Locator): Promise<Locator | null> {
  const selector = DOCK_SELECTORS[line]
  if (!selector) return null
  const dock = root.locator(selector)
  await expect(dock).toBeVisible()
  const boxes = await dock.evaluate((node: HTMLElement) => {
    const scroller = node.closest('.device-screen-content') as HTMLElement
    const rect = node.getBoundingClientRect()
    const content = scroller.getBoundingClientRect()
    return { dockBottom: rect.bottom, contentBottom: content.bottom, scrollHeight: scroller.scrollHeight, clientHeight: scroller.clientHeight }
  })
  expect(boxes.dockBottom, `${line} 底栏应贴住滚动容器底部：${JSON.stringify(boxes)}`).toBeGreaterThanOrEqual(boxes.contentBottom - 2)
  expect(boxes.dockBottom).toBeLessThanOrEqual(boxes.contentBottom + 2)
  return dock
}

const MAIN_TAB_SELECTORS: Record<string, string> = {
  x: '.x-main-tabs',
  weibo: '.weibo-main-tabs',
  xiaohongshu: '.xhs-main-tabs',
  zhihu: '.zhihu-main-tabs',
  douyin: '.film-main-tabs',
  threads: '.threads-main-tabs',
  jike: '.jike-main-tabs',
}

function expectNativeMetric(actualPx: number, screenWidthPx: number, expectedDp: number, label: string): void {
  const actualDp = actualPx * 360 / screenWidthPx
  expect(Math.abs(actualDp - expectedDp), `${label}：实际 ${actualDp}dp，真机节点 ${expectedDp}dp`).toBeLessThanOrEqual(2)
}

async function expectMainTabsAtBottom(line: string, scene: PreviewScene, root: Locator): Promise<void> {
  const selector = MAIN_TAB_SELECTORS[line]
  if (!selector || (scene !== 'feed' && !(line === 'threads' && scene === 'detail'))) return
  const container = sceneContainer(root.page(), line, scene)
  const tabs = container.locator(selector)
  await expect(tabs).toBeVisible()
  const boxes = await tabs.evaluate((node: HTMLElement) => {
    const scroller = node.closest('.device-screen-content') as HTMLElement
    const rect = node.getBoundingClientRect()
    const content = scroller.getBoundingClientRect()
    return { tabBottom: rect.bottom, contentBottom: content.bottom }
  })
  expect(Math.abs(boxes.tabBottom - boxes.contentBottom), `${line} 底部导航应贴住滚动容器底部：${JSON.stringify(boxes)}`).toBeLessThanOrEqual(2)
}

async function expectSceneStructure(line: Line, scene: PreviewScene, root: Locator, savedFields: Set<string>): Promise<void> {
  const visible = (selector: string) => expect(root.locator(selector).first(), `${line}/${scene} 应显示 ${selector}`).toBeVisible()
  if (!['appinn', 'wechat', 'douyin'].includes(line)) {
    await expect(root.locator('.preview-author-name, .film-phone-author-name').first(), `${line}/${scene} 应绑定测试账号`).toHaveText('预览测试账号')
  }
  if (line === 'douyin') {
    await expect(root.locator('.film-phone-account')).toContainText('@预览测试账号')
  }
  if (line === 'wechat' && scene === 'share') {
    await expect(root.locator('.share-from')).toContainText('预览测试账号')
  }
  if (line === 'zhihu' && scene === 'feed') {
    await expect(root.locator('.zhihu-feed-channels').getByRole('button', { name: '推荐', exact: true })).toHaveAttribute('data-active', 'true')
    const channelLefts = await root.locator('.zhihu-feed-channels .preview-action-text').evaluateAll((nodes) => nodes.slice(0, 7).map((node) => node.getBoundingClientRect().left))
    const screen = await root.evaluate((node: HTMLElement) => {
      const rect = (node.closest('.device-screen') as HTMLElement).getBoundingClientRect()
      return { left: rect.left, width: rect.width }
    })
    const nativeLefts = [16, 66, 116, 166, 216, 266, 313]
    channelLefts.forEach((left, index) => {
      expectNativeMetric(left - screen.left, screen.width, nativeLefts[index], `知乎频道 ${index + 1} 左缘`)
    })
    const searchBox = root.locator('.zhihu-search-box')
    await expect(searchBox).toBeVisible()
    const searchBoxBox = await searchBox.boundingBox()
    const searchBoxSize = await searchBox.evaluate((node: HTMLElement) => {
      const style = getComputedStyle(node)
      return { border: style.borderTopColor, borderWidth: Number.parseFloat(style.borderTopWidth) }
    })
    expect(searchBoxBox).toBeTruthy()
    expectNativeMetric(searchBoxBox!.height, screen.width, 40, '知乎信息流搜索框外框高度')
    expect(searchBoxSize.border, '知乎信息流搜索框外框应为知乎蓝').toBe('rgb(23, 114, 246)')
    expect(searchBoxSize.borderWidth, '知乎信息流搜索框外框应有描边').toBeGreaterThanOrEqual(1)
    const searchField = root.locator('.zhihu-search-field')
    await expect(searchField).toBeVisible()
    const searchFieldBox = await searchField.boundingBox()
    const searchSubmitBox = await root.locator('.zhihu-search-submit').boundingBox()
    expect(searchFieldBox).toBeTruthy()
    expect(searchSubmitBox).toBeTruthy()
    expectNativeMetric(searchFieldBox!.height, screen.width, 30, '知乎信息流搜索框高度')
    expectNativeMetric(searchSubmitBox!.width, screen.width, 56, '知乎信息流搜索按钮宽度')
    expectNativeMetric(searchSubmitBox!.height, screen.width, 30, '知乎信息流搜索按钮高度')
    await expect(root.locator('.preview-author time')).toHaveCount(0)
    await expect(root.locator('.preview-actions-answer .preview-action-button')).toHaveCount(3)
    const underlineColor = await root.locator('.zhihu-feed-channels [data-active="true"]').evaluate((node) => getComputedStyle(node, '::after').backgroundColor)
    expect(underlineColor, '知乎信息流选中频道下划线应为黑色').toBe('rgb(18, 18, 18)')
    const tabs = sceneContainer(root.page(), line, scene).locator('.zhihu-main-tabs')
    await expect(tabs.getByRole('button')).toHaveCount(5)
    await expect(tabs.locator('.preview-action-text')).toHaveText(['首页', '看山', '消息', '我的'])
    const kanshan = tabs.locator('[data-preview-action="zhihu-main-kanshan"]')
    await expect(kanshan.locator('.zhihu-kanshan-icon')).toBeVisible()
    await expect(kanshan.locator('svg')).toHaveCount(0)
    const kanshanBox = await kanshan.locator('.zhihu-kanshan-icon').boundingBox()
    const screenWidth = await root.evaluate((node) => (node.closest('.device-screen') as HTMLElement).getBoundingClientRect().width)
    expect(kanshanBox).toBeTruthy()
    expectNativeMetric(kanshanBox!.width, screenWidth, 28, '知乎看山图标宽度')
    await expectMainTabsAtBottom(line, scene, root)
  }
  if (line === 'wechat') {
    if (scene === 'messages') {
      await visible('.feed-card-title')
      await visible('.preview-author')
      await expect(root.locator('.preview-time')).toHaveText('11月20日')
      const authorBox = await root.locator('.wechat-message-open > .preview-author').evaluate((node: HTMLElement) => {
        const style = getComputedStyle(node)
        return {
          display: style.display,
          paddingLeft: Number.parseFloat(style.paddingLeft),
          paddingRight: Number.parseFloat(style.paddingRight),
          screenWidth: (node.closest('.device-screen') as HTMLElement).getBoundingClientRect().width,
        }
      })
      expect(authorBox.display).toBe('grid')
      expectNativeMetric(authorBox.paddingLeft, authorBox.screenWidth, 12, '微信消息列表作者区内边距')
      expectNativeMetric(authorBox.paddingRight, authorBox.screenWidth, 12, '微信消息列表作者区内边距')
      const avatarSize = await root.locator('.preview-avatar').evaluate((node: HTMLElement) => node.getBoundingClientRect().width)
      expectNativeMetric(avatarSize, authorBox.screenWidth, 28, '微信消息列表作者头像')
      const titleBox = await root.locator('.wechat-message-title').evaluate((node: HTMLElement) => {
        const style = getComputedStyle(node)
        return {
          fontSize: Number.parseFloat(style.fontSize),
          paddingLeft: Number.parseFloat(style.paddingLeft),
          screenWidth: (node.closest('.device-screen') as HTMLElement).getBoundingClientRect().width,
        }
      })
      expectNativeMetric(titleBox.fontSize, titleBox.screenWidth, 17, '微信消息列表标题字号')
      expectNativeMetric(titleBox.paddingLeft, titleBox.screenWidth, 16, '微信消息列表标题内边距')
      const nav = root.page().locator('.wechat-native-nav')
      const back = nav.locator('[data-preview-action="wechat-back"]')
      await expect(back).toBeVisible()
      await expect(back).toHaveAttribute('aria-label', copyZh.platformPreview.backToChats)
      await expect(back).toHaveAttribute('data-preview-feedback-kind', 'preview')
      await back.click()
      await expect(root).toBeVisible()
      await expect(root.page().locator('.wechat-messages-scene')).toBeVisible()
      await expect(nav.getByRole('button', { name: '搜索', exact: true })).toBeVisible()
      await expect(nav.getByRole('button', { name: '听书', exact: true })).toBeVisible()
      await expect(nav.getByRole('button', { name: '个人中心', exact: true })).toBeVisible()
      await expect(nav.getByRole('button', { name: '更多', exact: true })).toHaveCount(0)
      const cardBox = await root.evaluate((node: HTMLElement) => {
        const scene = node.closest('.preview-scene') as HTMLElement
        return { cardLeft: node.getBoundingClientRect().left, sceneLeft: scene.getBoundingClientRect().left, radius: getComputedStyle(node).borderRadius }
      })
      expect(cardBox.cardLeft, '消息卡片应与灰色信息流背景留出边距').toBeGreaterThan(cardBox.sceneLeft + 2)
      expect(Number.parseFloat(cardBox.radius), '消息卡片应为圆角白卡').toBeGreaterThan(0)
      const background = await root.evaluate((node: HTMLElement) => getComputedStyle(node.closest('.device-screen-content') as HTMLElement).backgroundColor)
      expect(background, '消息页滚动区域应有灰色背景').not.toBe('rgba(0, 0, 0, 0)')
      const dateBox = await root.locator('.preview-time').boundingBox()
      const messageBox = await root.evaluate((node: HTMLElement) => {
        const scroller = node.closest('.device-screen-content') as HTMLElement
        return { right: scroller.getBoundingClientRect().right, width: node.getBoundingClientRect().width }
      })
      expect(dateBox, '消息日期应有几何区域').toBeTruthy()
      expect(dateBox!.x + dateBox!.width, `消息日期应完整保留在屏幕内：${JSON.stringify({ dateBox, messageBox })}`).toBeLessThanOrEqual(messageBox.right - 4)
      if (savedFields.has('cover')) await visible('.feed-cover')
    } else if (scene === 'home') {
      await visible('.wechat-home-profile .preview-avatar')
      await expect(root.locator('.wechat-home-profile .preview-author-name')).toHaveText('预览测试账号')
      await expect(root.locator('.wechat-home-job')).toHaveText('软件工程师')
      await expect(root.locator('.wechat-home-region')).toHaveText('上海')
      await expect(root.locator('.wechat-home-bio')).toHaveText('专注产品与工程实践的作者')
      await expect(root.locator('.home-feed-tabs .preview-action-text')).toHaveText(['全部', '贴图', '文章'])
      const homeActions = await root.locator('.wechat-home-actions button').evaluateAll((nodes) => nodes.map((node) => {
        const rect = node.getBoundingClientRect()
        return { width: rect.width, background: getComputedStyle(node).backgroundColor }
      }))
      expect(homeActions).toHaveLength(2)
      expect(Math.abs(homeActions[0].width - homeActions[1].width)).toBeLessThanOrEqual(1)
      expect(homeActions[1].background).not.toBe('rgba(0, 0, 0, 0)')
      await visible('.home-row-title')
      await expect(root.locator('.home-row-date')).toHaveText('11月20日')
      if (savedFields.has('cover')) await visible('.home-hero-cover')
      const [dateBox, coverBox, titleBox] = await Promise.all([
        root.locator('.home-row-date').boundingBox(),
        root.locator('.home-hero-cover').boundingBox(),
        root.locator('.home-row-title').boundingBox(),
      ])
      expect(dateBox && titleBox, '公众号主页文章卡应有日期和标题').toBeTruthy()
      expect(dateBox!.y + dateBox!.height, '主页日期应位于标题之前').toBeLessThanOrEqual(titleBox!.y + 1)
      if (savedFields.has('cover')) {
        expect(coverBox, '公众号主页文章卡应有封面').toBeTruthy()
        expect(dateBox!.y + dateBox!.height, '主页日期应位于封面之前').toBeLessThanOrEqual(coverBox!.y + 1)
        expect(coverBox!.y + coverBox!.height, '主页封面应位于标题之前').toBeLessThanOrEqual(titleBox!.y + 1)
      }
      const follow = root.locator('.wechat-home-follow')
      await follow.click()
      await expect(follow).toHaveAttribute('aria-pressed', 'true')
      await follow.click()
      await expect(follow).toHaveAttribute('aria-pressed', 'false')
    } else if (scene === 'body') {
      await visible('.phone-title')
      await visible('.phone-meta')
      await expect(root.locator('.wechat-article-meta strong')).toHaveText('预览测试账号')
      await expect(root.locator('.wechat-article-actions .preview-author-name')).toHaveText('预览测试账号')
      await expect(root.page().locator('.wechat-native-nav strong')).toHaveCount(0)
      await expect(root.page().locator('[data-preview-action="wechat-back"]')).toHaveAttribute('aria-label', copyZh.platformPreview.backToMessages)
      const accountBox = await root.locator('.wechat-article-meta strong').boundingBox()
      const dateBox = await root.locator('.wechat-article-meta time').boundingBox()
      expect(accountBox && dateBox, '公众号正文应显示账号与发布时间').toBeTruthy()
      expect(dateBox!.y, '公众号正文的发布时间应位于账号下一行').toBeGreaterThanOrEqual(accountBox!.y + accountBox!.height)
      await visible('.phone-body')
      const footer = root.locator('.wechat-article-actions')
      await expect(footer).toBeVisible()
      const footerWidth = await footer.evaluate((node: HTMLElement) => ({ scroll: node.scrollWidth, client: node.clientWidth }))
      expect(footerWidth.scroll).toBeLessThanOrEqual(footerWidth.client + 1)
      await expect(root.getByRole('button', { name: '赞', exact: true })).toBeVisible()
      await expect(root.getByRole('button', { name: '分享', exact: true })).toBeVisible()
      await expect(root.getByRole('button', { name: '在看', exact: true })).toBeVisible()
      const articleLabels = await root.locator('.wechat-article-action-group .preview-action-button').evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')))
      expect(articleLabels, '公众号文章底栏顺序应为 赞/分享/在看').toEqual(['赞', '分享', '在看'])
      await expect(root.locator('[data-preview-action="wechat-like"] [data-preview-icon="channels-thumb"]'), '公众号正文赞应为微信拇指').toBeVisible()
      await expect(root.locator('[data-preview-action="wechat-share"] [data-preview-icon="channels-share"]'), '公众号正文分享应为微信弧形转发箭头').toBeVisible()
      await expect(root.locator('[data-preview-action="wechat-wow"] [data-preview-icon="channels-heart"]'), '公众号正文在看应为微信心形').toBeVisible()
      await expect(root.locator('.wechat-article-action-group svg.lucide'), '公众号正文底栏不应混用通用图标').toHaveCount(0)
      const articleAction = await root.locator('.wechat-article-action-group svg').first().evaluate((node: SVGElement) => {
        const rect = node.getBoundingClientRect()
        const screen = (node.closest('.device-screen') as HTMLElement).getBoundingClientRect()
        return { width: rect.width, stroke: Number.parseFloat(getComputedStyle(node).strokeWidth), screenWidth: screen.width }
      })
      expectNativeMetric(articleAction.width, articleAction.screenWidth, 26, '公众号正文底栏图标盒')
      expect(Math.abs(articleAction.stroke * 360 / articleAction.screenWidth - 1.4), `公众号正文底栏图标描边应为 1.4dp：${JSON.stringify(articleAction)}`).toBeLessThanOrEqual(0.2)
    } else {
      await visible('.share-title')
      await visible('.share-from .channel-mark')
      if (savedFields.has('digest')) await visible('.share-digest')
      if (savedFields.has('cover')) await visible('.share-thumb')
    }
    return
  }

  if (line === 'douyin' || line === 'wechat-channels') {
    await visible('.film-phone-desc')
    if (scene === 'detail') await visible('.film-phone-time')
    else await expect(root.locator('.film-phone-time')).toBeHidden()
    await visible(line === 'douyin' ? '.film-phone-account' : '.film-phone-bar .film-phone-author')
    // 抖音另有头像加号和音乐唱片，不计入四个互动动作；视频号底栏正好四个动作。
    await expect(root.locator('.film-phone-actions .film-action')).toHaveCount(4)
    await visible('.film-phone-actions')
    if (line === 'wechat-channels') {
      const labels = await root.locator('.film-phone-actions .film-action').evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')))
      expect(labels, '视频号的拇指赞与爱心赞应有不同的无障碍名称').toEqual(['赞', '分享', '喜欢', '评论'])
    }
    if (line === 'douyin') {
      const labels = await root.locator('.film-phone-actions .film-action').evaluateAll((buttons) => buttons.map((button) => button.getAttribute('aria-label')))
      expect(labels, '抖音右侧操作栏顺序应为 赞/评论/收藏/分享').toEqual(['赞', '评论', '收藏', '分享'])
    }
    if (savedFields.has('topics')) await visible('.film-phone-copy .preview-topics')
    if (savedFields.has('location')) await visible('.film-phone-copy .preview-location')
    return
  }

  if (line === 'xiaohongshu' || line === 'wechat-pic') {
    await visible('.preview-author-name')
    await visible('.note-preview-copy h2')
    if (scene === 'detail') await visible('.outbox-preview-text')
    if (line === 'xiaohongshu' && scene === 'detail') {
      await visible('.note-detail-actions')
      await expect(root.locator('[data-preview-action="xhs-save"] svg.lucide-star')).toBeVisible()
    }
    if (line === 'wechat-pic' && scene === 'detail') {
      await visible('.wechat-pic-nav')
      await expect(root.locator('.wechat-pic-nav .preview-author')).toHaveCount(0)
      await expect(root.locator('.wechat-pic-account .preview-author-name')).toHaveText('预览测试账号')
      await expect(root.locator('.wechat-pic-actions .preview-comment-entry')).toHaveCount(0)
      await expect(root.locator('[data-preview-action="wxp-save"]')).toHaveCount(0)
      const bodyStyle = await root.locator('.outbox-preview-text').evaluate((node: HTMLElement) => {
        const style = getComputedStyle(node)
        return {
          fontSize: Number.parseFloat(style.fontSize),
          lineHeight: Number.parseFloat(style.lineHeight),
          screenWidth: (node.closest('.device-screen') as HTMLElement).getBoundingClientRect().width,
        }
      })
      expectNativeMetric(bodyStyle.fontSize, bodyStyle.screenWidth, 16, '微信图片消息正文字号')
      expectNativeMetric(bodyStyle.lineHeight, bodyStyle.screenWidth, 24, '微信图片消息正文行高')
      const image = root.locator('.image-carousel-slide img').first()
      await image.evaluate((node: HTMLImageElement) => node.complete ? undefined : new Promise<void>((resolve) => { node.onload = () => resolve(); node.onerror = () => resolve() }))
      const imageBox = await image.boundingBox()
      const screenBox = await root.evaluate((node: HTMLElement) => node.closest('.device-screen')?.getBoundingClientRect())
      expect(imageBox && screenBox, '微信图片消息应有图片和屏幕区域').toBeTruthy()
      expect(imageBox!.x, '微信详情图片应占满屏幕宽度').toBeLessThanOrEqual(screenBox!.x + 1)
      expect(imageBox!.x + imageBox!.width).toBeGreaterThanOrEqual(screenBox!.right - 1)
      expect(imageBox!.height / imageBox!.width, '微信图片详情应使用 3:4 展示槽位').toBeCloseTo(4 / 3, 1)
      const labels = await root.locator('.wechat-pic-action-group .preview-action-button').evaluateAll((nodes) => nodes.map((node) => node.getAttribute('aria-label')))
      expect(labels).toEqual(['赞', '分享', '喜欢', '评论'])
      await expect(root.locator('[data-preview-action="wxp-share"] [data-preview-icon="channels-share"]'), '公众号贴图分享应为微信弧形转发箭头').toBeVisible()
      await expect(root.locator('[data-preview-action="wxp-like"] [data-preview-icon="channels-thumb"]'), '公众号贴图赞应为微信拇指').toBeVisible()
      await expect(root.locator('[data-preview-action="wxp-love"] [data-preview-icon="channels-heart"]'), '公众号贴图喜欢应为微信心形').toBeVisible()
      await expect(root.locator('[data-preview-action="wxp-comments"] [data-preview-icon="channels-comment"]'), '公众号贴图评论应为微信气泡').toBeVisible()
      await expect(root.locator('.wechat-pic-action-group svg.lucide'), '公众号贴图底栏不应混用通用图标').toHaveCount(0)
      const picAction = await root.locator('.wechat-pic-action-group svg').first().evaluate((node: SVGElement) => {
        const rect = node.getBoundingClientRect()
        const screen = (node.closest('.device-screen') as HTMLElement).getBoundingClientRect()
        return { width: rect.width, stroke: Number.parseFloat(getComputedStyle(node).strokeWidth), screenWidth: screen.width }
      })
      expectNativeMetric(picAction.width, picAction.screenWidth, 28, '公众号贴图底栏图标盒')
      expect(Math.abs(picAction.stroke * 360 / picAction.screenWidth - 1.4), `公众号贴图底栏图标描边应为 1.4dp：${JSON.stringify(picAction)}`).toBeLessThanOrEqual(0.2)
      const footerGeometry = await root.locator('.wechat-pic-actions').evaluate((node: HTMLElement) => {
        const rect = node.getBoundingClientRect()
        const screen = (node.closest('.device-screen') as HTMLElement).getBoundingClientRect()
        const account = node.querySelector('.wechat-pic-account')!.getBoundingClientRect()
        const actions = node.querySelector('.wechat-pic-action-group')!.getBoundingClientRect()
        return { width: rect.width, scrollWidth: node.scrollWidth, left: rect.left, right: rect.right, screenLeft: screen.left, screenRight: screen.right, accountRight: account.right, actionsLeft: actions.left }
      })
      expect(footerGeometry.scrollWidth).toBeLessThanOrEqual(footerGeometry.width + 1)
      expect(footerGeometry.left).toBeGreaterThanOrEqual(footerGeometry.screenLeft - 1)
      expect(footerGeometry.right).toBeLessThanOrEqual(footerGeometry.screenRight + 1)
      expect(footerGeometry.accountRight).toBeLessThanOrEqual(footerGeometry.actionsLeft + 1)
      const follow = root.locator('.wechat-pic-follow')
      await expect(follow).toHaveAttribute('aria-pressed', 'false')
      await expect(follow).toHaveText('+关注')
      const picFollow = await follow.evaluate((node: HTMLElement) => {
        const rect = node.getBoundingClientRect()
        const screen = (node.closest('.device-screen') as HTMLElement).getBoundingClientRect()
        const style = getComputedStyle(node)
        return { height: rect.height, radius: Number.parseFloat(style.borderTopLeftRadius), background: style.backgroundColor, color: style.color, screenWidth: screen.width }
      })
      expectNativeMetric(picFollow.height, picFollow.screenWidth, 20, '公众号贴图关注胶囊高度')
      expect(Math.abs(picFollow.radius * 360 / picFollow.screenWidth - 4.5), `公众号贴图关注胶囊圆角应为 4.5dp：${JSON.stringify(picFollow)}`).toBeLessThanOrEqual(0.4)
      expect(picFollow.background, '公众号贴图关注胶囊应为 #58BE6A 绿底').toBe('rgb(88, 190, 106)')
      expect(picFollow.color, '公众号贴图关注胶囊应为白字').toBe('rgb(255, 255, 255)')
      await follow.click()
      await expect(follow).toHaveAttribute('aria-pressed', 'true')
      await follow.click()
      await expect(follow).toHaveAttribute('aria-pressed', 'false')
    }
    if (line === 'xiaohongshu' && scene === 'feed') {
      await visible('.note-feed-author .note-feed-like')
      const tabs = sceneContainer(root.page(), line, scene).locator('.xhs-main-tabs')
      await expect(tabs.getByRole('button')).toHaveCount(5)
      await expect(tabs.locator('.preview-action-text')).toHaveText(['首页', '市集', '消息', '我'])
      await expectMainTabsAtBottom(line, scene, root)
      const container = sceneContainer(root.page(), line, scene)
      await expect(container.locator('.note-feed-channels').getByRole('button')).toHaveCount(3)
      await expect(container.locator('.note-feed-channels .preview-action-text')).toHaveText(['关注', '发现', '上海'])
      await expect(container.locator('.note-category-tabs')).toHaveCount(0)
    }
    if (savedFields.has('images')) await visible(scene === 'detail' ? '.image-carousel-track img' : '.platform-feed-cover')
    if (line === 'xiaohongshu' && scene === 'detail') {
      const iconLefts = await root.locator('.note-detail-actions .preview-action-button svg').evaluateAll((nodes) => {
        const screen = (nodes[0].closest('.device-screen') as HTMLElement).getBoundingClientRect()
        return nodes.map((node) => ({ left: node.getBoundingClientRect().left - screen.left, screenWidth: screen.width }))
      })
      const nativeLefts = [159.7, 226.2, 292.6]
      iconLefts.forEach((icon, index) => {
        expectNativeMetric(icon.left, icon.screenWidth, nativeLefts[index], `小红书详情第 ${index + 1} 个图标左缘`)
      })
    }
    if (line === 'xiaohongshu' && scene === 'feed') {
      const card = root.locator('.note-feed-card').first()
      const cardBox = await card.boundingBox()
      const screenBox = await root.evaluate((node: HTMLElement) => (node.closest('.device-screen') as HTMLElement).getBoundingClientRect())
      expect(cardBox, '小红书首卡应有几何区域').toBeTruthy()
      expectNativeMetric(cardBox!.x - screenBox.left, screenBox.width, 5, '小红书首卡左缘')
      expectNativeMetric(cardBox!.width, screenBox.width, 172.67, '小红书首卡宽度')
    }
    return
  }

  if (line === 'jike') {
    const container = sceneContainer(root.page(), line, scene)
    const nav = root.locator('.social-native-nav')
    if (scene === 'feed') {
      await expect(nav.locator('strong')).toHaveText(copyZh.platformPreview.jikeTimeline)
      await expect(nav.locator('[data-preview-action="jike-camera"]')).toBeVisible()
      const story = container.locator('[data-preview-action="jike-story-camera"]')
      await expect(story).toHaveAttribute('aria-label', copyZh.platformPreview.jikeStory)
      await expect(story.locator('.preview-action-text')).toHaveText(copyZh.platformPreview.jikeStory)
      await expect(story.locator('.preview-avatar')).toHaveText('预')
      await expect(root.locator('.jike-feed-header + .preview-author')).toBeVisible()
      const screenWidth = await root.evaluate((node) => (node.closest('.device-screen') as HTMLElement).getBoundingClientRect().width)
      const [storyBox, avatarBox] = await Promise.all([story.boundingBox(), story.locator('.preview-avatar').boundingBox()])
      expect(storyBox && avatarBox).toBeTruthy()
      expectNativeMetric(storyBox!.width, screenWidth, 70, '即刻开拍入口宽度')
      expectNativeMetric(storyBox!.height, screenWidth, 100, '即刻开拍入口高度')
      expectNativeMetric(avatarBox!.width, screenWidth, 50, '即刻开拍头像宽度')
      const tabs = container.locator('.jike-main-tabs')
      await expect(tabs.getByRole('button')).toHaveCount(5)
      await expect(tabs.locator('.preview-action-text')).toHaveText(['动态', '发现', '即刻镇', '通知', '我'])
      await expect(tabs.locator('[data-preview-icon="jike-timeline"]'), '即刻动态应为实心人像').toBeVisible()
      await expect(tabs.locator('[data-preview-icon="jike-town"]')).toBeVisible()
      await expect(tabs.locator('[data-preview-icon="jike-notice"]'), '即刻通知应为线框气泡').toBeVisible()
      await expect(tabs.locator('svg.lucide-users, svg.lucide-bell')).toHaveCount(0)
      const jikeTabColors = await tabs.getByRole('button').evaluateAll((nodes) => nodes.map((node) => ({
        icon: getComputedStyle(node).color,
        label: getComputedStyle(node.querySelector('.preview-action-text') as HTMLElement).color,
      })))
      expect(jikeTabColors.every((item) => item.icon === 'rgb(51, 51, 51)'), `即刻底栏图标应为 #333：${JSON.stringify(jikeTabColors)}`).toBe(true)
      expect(jikeTabColors.every((item) => item.label === 'rgb(128, 128, 128)'), `即刻底栏标签应为 #808080：${JSON.stringify(jikeTabColors)}`).toBe(true)
      await expect(container.locator('[data-preview-action="jike-post-compose"]')).toBeVisible()
      await expect(root.locator('.social-actions [data-preview-action="jike-更多"]')).toBeVisible()
      await expect(root.locator('.jike-detail-reply')).toHaveCount(0)
      await expectMainTabsAtBottom(line, scene, root)
    } else {
      await expect(nav.locator('strong')).toHaveText(copyZh.platformPreview.jikeDetailTitle)
      await expect(nav.locator('.social-back')).toHaveAttribute('aria-label', copyZh.platformPreview.backToFeed)
      await expect(container.locator('.jike-main-tabs')).toHaveCount(0)
      await expect(root.locator('.jike-detail-reply')).toBeVisible()
      await expect(root.locator('.jike-detail-reply .preview-comment-entry')).toHaveText(copyZh.platformPreview.jikeReplyTo('预览测试账号'))
      await expect(root.locator('[data-preview-action="jike-send-reply"]')).toHaveText(copyZh.platformPreview.sendReply)
      const jikeReplyStyles = await root.locator('.jike-detail-reply').evaluate((node: HTMLElement) => {
        const input = node.querySelector('.preview-comment-entry') as HTMLElement
        const send = node.querySelector('.jike-reply-send') as HTMLElement
        const read = (element: HTMLElement) => {
          const style = getComputedStyle(element)
          return { background: style.backgroundColor, radius: style.borderRadius, color: style.color, fontWeight: style.fontWeight }
        }
        return { barBorderTop: getComputedStyle(node).borderTopWidth, input: read(input), send: read(send) }
      })
      expect(jikeReplyStyles.barBorderTop, '即刻详情回复条为无顶边的白底通栏').toBe('0px')
      expect(jikeReplyStyles.input, '即刻回复输入应为透明扁平占位').toMatchObject({ background: 'rgba(0, 0, 0, 0)', radius: '0px', color: 'rgb(191, 191, 191)', fontWeight: '400' })
      expect(jikeReplyStyles.send, '即刻发送应为灰字无底色').toMatchObject({ background: 'rgba(0, 0, 0, 0)', radius: '0px', color: 'rgb(128, 128, 128)', fontWeight: '400' })
      await expect(nav.locator('.social-more')).toHaveCount(0)
      const authorMore = root.locator('.preview-author [data-preview-action="jike-author-more"]')
      await expect(authorMore).toBeVisible()
      const [nameBox, moreBox, timeBox] = await Promise.all([
        root.locator('.preview-author-name').boundingBox(),
        authorMore.boundingBox(),
        root.locator('.preview-author time').boundingBox(),
      ])
      expect(nameBox && moreBox && timeBox).toBeTruthy()
      expect(moreBox!.y, '即刻详情更多按钮应与昵称行相交').toBeLessThan(nameBox!.y + nameBox!.height)
      expect(moreBox!.y + moreBox!.height).toBeGreaterThan(nameBox!.y)
      expect(moreBox!.y, '即刻详情更多按钮不应落到时间行').toBeLessThan(timeBox!.y)
    }
  }
  if (line === 'threads') {
    const container = sceneContainer(root.page(), line, scene)
    const tabs = container.locator('.threads-main-tabs')
    await expect(tabs.getByRole('button')).toHaveCount(5)
    await expect(tabs.getByRole('button', { name: '首页', exact: true })).toHaveAttribute('data-active', 'true')
    if (scene === 'detail') {
      const follow = container.locator('.threads-detail-follow')
      await expect(follow).toBeVisible()
      await expect(follow).toHaveAttribute('aria-pressed', 'false')
      await follow.click()
      await expect(follow).toHaveAttribute('aria-pressed', 'true')
      await follow.click()
      await expect(follow).toHaveAttribute('aria-pressed', 'false')
      await expect(container.locator('.threads-detail-nav strong')).toHaveText('帖子')
      await expect(container.locator('[data-preview-action="threads-notifications"]')).toBeVisible()
    } else {
      await expect(container.locator('.threads-author-more')).toBeVisible()
    }
    await expectMainTabsAtBottom(line, scene, root)
  }
  if (line === 'threads' && scene === 'feed') {
    await expect(root.locator('.threads-feed-nav .channel-mark[data-channel="threads"]')).toBeVisible()
    await expect(root.locator('.threads-feed-nav [data-preview-action="threads-feed-menu"]')).toBeVisible()
    await expect(root.locator('.threads-feed-nav [data-preview-action="threads-feed-search"]')).toBeVisible()
    const compose = root.locator('.threads-compose-row')
    await expect(compose.locator('.preview-avatar')).toBeVisible()
    await expect(compose.getByRole('button', { name: '新鲜事？', exact: true })).toBeVisible()
    const [navBox, composeBox, postAvatarBox] = await Promise.all([
      root.locator('.threads-feed-nav').boundingBox(),
      compose.boundingBox(),
      root.locator(':scope > .preview-author > .preview-avatar').boundingBox(),
    ])
    expect(navBox && composeBox && postAvatarBox, 'Threads 导航、发布入口和首条帖子应有几何区域').toBeTruthy()
    expect(composeBox!.y, 'Threads 发布入口应位于顶部导航之后').toBeGreaterThanOrEqual(navBox!.y + navBox!.height - 1)
    expect(composeBox!.y + composeBox!.height, 'Threads 发布入口应位于首条帖子之前').toBeLessThanOrEqual(postAvatarBox!.y + 1)
  }
  if (line === 'bluesky' && scene === 'feed') {
    const container = sceneContainer(root.page(), line, scene)
    await expect(container.locator('.social-feed-tabs-bluesky .preview-action-text')).toHaveText(['发现', '关注'])
    await expect(container.locator('.social-feed-tabs-bluesky [data-active="true"]')).toHaveText('发现')
    await expect(container.locator('.bluesky-app-nav .channel-mark[data-channel="bluesky"]')).toBeVisible()
    await expect(container.locator('[data-preview-action="bluesky-feed-menu"]')).toBeVisible()
    await expect(container.locator('[data-preview-action="bluesky-feed-feeds"]')).toBeVisible()
  }
  if (line === 'mastodon' && scene === 'feed') {
    const container = sceneContainer(root.page(), line, scene)
    await expect(container.locator('.mastodon-feed-nav [data-preview-action="mastodon-feed-settings"]')).toBeVisible()
    await expect(container.locator('.mastodon-feed-nav [data-preview-action="mastodon-feed-compose"]')).toBeVisible()
  }
  if (['x', 'weibo', 'threads', 'bluesky', 'mastodon', 'jike'].includes(line)) {
    const actionCounts: Record<string, number> = { x: 6, weibo: 3, threads: 4, bluesky: 6, mastodon: 6, jike: 4 }
    const actionOrders: Record<string, string[]> = {
      x: ['评论', '转发', '赞', '浏览', '收藏', '分享'],
      weibo: ['转发', '评论', '赞'],
      threads: ['赞', '评论', '转发', '分享'],
      bluesky: ['评论', '转发', '赞', '收藏', '分享', '更多'],
      mastodon: ['评论', '转发', '赞', '收藏', '分享', '更多'],
      jike: ['赞', '评论', '转发', '更多'],
    }
    await expect(root.locator('.social-actions .social-action'), `${line} 操作数量`).toHaveCount(actionCounts[line] ?? 0)
    await expect(root.locator('.social-actions .social-action svg, .social-actions .social-action img')).toHaveCount(actionCounts[line] ?? 0)
    const actionOrder = await root.locator('.social-actions .social-action').evaluateAll((buttons) => {
      const items = buttons.map((button) => {
        const rect = button.getBoundingClientRect()
        return { label: button.getAttribute('aria-label') ?? '', x: rect.left, center: rect.top + rect.height / 2 }
      })
      const rowCenter = items.length ? items[0].center : 0
      return {
        dom: items.map((item) => item.label),
        visual: items.filter((item) => Math.abs(item.center - rowCenter) <= 2).sort((a, b) => a.x - b.x).map((item) => item.label),
      }
    })
    expect(actionOrder.dom, `${line} 按钮顺序应对齐官方客户端`).toEqual(actionOrders[line])
    expect(actionOrder.visual, `${line} 按钮视觉顺序应与官方从左到右一致`).toEqual(actionOrders[line])
    if (line === 'weibo') {
      await expect(root.locator('[data-preview-action="weibo-转发"] [data-preview-icon="box-share"]'), '微博转发应为方框外跳箭头').toBeVisible()
      await expect(root.locator('[data-preview-action="weibo-赞"] [data-preview-icon="weibo-like"]'), '微博赞应为红包形按钮').toBeVisible()
    }
    if (line === 'jike') {
      await expect(root.locator('[data-preview-action="jike-转发"] [data-preview-icon="box-share"]'), '即刻转发应为方框外跳箭头').toBeVisible()
    }
    if (line === 'bluesky') {
      await expect(root.locator('[data-preview-action="bluesky-分享"] [data-preview-icon="curved-share"]'), 'Bluesky 分享应为回弯箭头').toBeVisible()
    }
    if (line === 'mastodon') {
      await expect(root.locator('[data-preview-action="mastodon-分享"] [data-preview-icon="curved-share"]'), 'Mastodon 分享应为回弯箭头').toBeVisible()
      await expect(root.locator('[data-preview-action="mastodon-赞"] svg.lucide-star'), 'Mastodon 赞应为星标').toBeVisible()
    }
    if (line === 'threads') {
      const rowSpan = await root.locator('.social-actions-threads .social-action').evaluateAll((buttons) => {
        const screen = buttons[0]?.closest('.device-screen')?.getBoundingClientRect()
        if (!screen) return 1
        return Math.max(...buttons.map((button) => button.getBoundingClientRect().right - screen.left)) / screen.width
      })
      expect(rowSpan, 'Threads 操作栏按官方靠左紧凑排列，不拉伸铺满整行').toBeLessThan(0.75)
    }
    await visible('.preview-post-content')
    await visible('.social-actions')
    await visible('.preview-author time, .timeline-detail-meta time')
    if (savedFields.has('images') && line !== 'jike') await visible('.post-image-grid img, .image-carousel-track img')
    if (line === 'jike') await visible('.preview-segments')
    return
  }

  await visible('.platform-title')
  if (line === 'appinn') await visible(scene === 'feed' ? '.appinn-feed-meta' : '.appinn-byline')
  else if (scene !== 'node-list') await visible('.preview-author-name')
  if (scene === 'node-list') {
    await visible('.v2ex-node-header .v2ex-breadcrumb')
    await expect(root.locator('.v2ex-node-header .v2ex-node')).toHaveText(NODE)
    await visible('.v2ex-node-tabs')
    await expect(root.locator('.v2ex-node-header .v2ex-node')).toHaveCount(1)
    const subscribe = root.locator('.v2ex-node-subscribe')
    await expect(subscribe).toHaveText('订阅')
    await expect(subscribe).toHaveAttribute('aria-pressed', 'false')
    await subscribe.click()
    await expect(subscribe).toHaveText('已订阅')
    await expect(subscribe).toHaveAttribute('aria-pressed', 'true')
    await subscribe.click()
    await expect(subscribe).toHaveText('订阅')
    await expect(subscribe).toHaveAttribute('aria-pressed', 'false')
    await visible('.v2ex-node-search .v2ex-search-submit')
    await expect(root.locator('.v2ex-node-pagination')).toHaveCount(2)
    await expect(root.locator('.v2ex-jump-page')).toHaveCount(2)
    await expect(root.locator('.v2ex-node-heading')).toHaveCount(0)
    await visible('.v2ex-topic-table')
    await visible('.v2ex-topic-main .v2ex-topic-meta')
    await visible('.v2ex-topic-reply')
    expect(await root.locator('.v2ex-topic-avatar-cell .preview-avatar').evaluate((node) => getComputedStyle(node).display !== 'none')).toBe(true)
    const columns = await root.locator('.v2ex-topic-main').evaluate((cell) => {
      const title = cell.querySelector('.platform-title')
      if (!(title instanceof HTMLElement)) return undefined
      const range = document.createRange()
      range.selectNodeContents(title)
      const textLeft = range.getClientRects()[0]?.left ?? title.getBoundingClientRect().left
      return { cellLeft: cell.getBoundingClientRect().left, textLeft, align: getComputedStyle(title).textAlign }
    })
    expect(['start', 'left']).toContain(columns?.align)
    expect((columns?.textLeft ?? 0) - (columns?.cellLeft ?? 0)).toBeLessThanOrEqual(12)
    return
  }
  if (line === 'v2ex' && scene === 'detail') {
    const headerGeometry = await root.locator('.v2ex-topic-header').evaluate((header: HTMLElement) => {
      const title = header.querySelector('h2') as HTMLElement
      const avatar = header.querySelector('.preview-avatar') as HTMLElement
      const meta = header.querySelector('.preview-author-meta') as HTMLElement
      const range = document.createRange()
      range.selectNodeContents(title)
      const titleTextRight = Math.max(...[...range.getClientRects()].map((rect) => rect.right))
      const avatarRect = avatar.getBoundingClientRect()
      const metaRect = meta.getBoundingClientRect()
      return { titleTextRight, avatarLeft: avatarRect.left, avatarBottom: avatarRect.bottom, metaTop: metaRect.top }
    })
    expect(headerGeometry.titleTextRight, `V2EX 标题文字不应伸入头像区域：${JSON.stringify(headerGeometry)}`).toBeLessThanOrEqual(headerGeometry.avatarLeft + 1)
    expect(headerGeometry.avatarBottom, `V2EX 头像应位于标题行，不侵入作者信息行：${JSON.stringify(headerGeometry)}`).toBeLessThanOrEqual(headerGeometry.metaTop + 1)
  }
  if (line === 'appinn' && scene === 'feed') {
    await expect(root.locator('.appinn-feed-meta time')).toHaveText('2026/11/20')
    const titleBox = await root.locator('.platform-title').boundingBox()
    const metaBox = await root.locator('.appinn-feed-meta').boundingBox()
    expect(titleBox && metaBox, 'AppInn 列表标题和元信息应有几何区域').toBeTruthy()
    expect(titleBox!.y, 'AppInn 列表标题应位于分类和日期之前').toBeLessThan(metaBox!.y)
  }
  if (line === 'sspai' && scene === 'detail') {
    await expect(root.locator('.sspai-publish-date')).toHaveText('2026年11月20日')
    await expect(root.locator('[data-preview-action="article-article-赞"] svg.lucide-zap'), '少数派赞应为闪电').toBeVisible()
    await expect(root.locator('[data-preview-action="article-article-share"] [data-preview-icon="box-share"]'), '少数派分享应为方框外跳箭头').toBeVisible()
  }
  if (line === 'juejin' && scene === 'detail' && savedFields.has('category')) {
    await expect(root.locator('[data-preview-action="article-article-收藏"] svg.lucide-star'), '掘金收藏应为星标').toBeVisible()
    await expect(root.locator('[data-preview-action="article-article-share"] [data-preview-icon="box-share"]'), '掘金分享应为方框外跳箭头').toBeVisible()
    const bodyBox = await root.locator('.outbox-block-body').boundingBox()
    const categoryBox = await root.locator('.juejin-tag-list [data-preview="field.meta.category"]').boundingBox()
    expect(bodyBox && categoryBox, '掘金正文和分类标签应有几何区域').toBeTruthy()
    expect(categoryBox!.y, '掘金分类应位于正文后的标签区').toBeGreaterThan(bodyBox!.y)
    await expect(root.locator('.juejin-byline .article-category')).toHaveCount(0)
  }
  if (line === 'sspai' && scene === 'feed') {
    await expect(root.locator('.preview-summary')).toHaveCount(0)
    return
  }
  if (scene === 'feed' && line !== 'zhihu') {
    if (line === 'appinn') await visible('.appinn-read-more')
    if (line === 'juejin') await visible('.juejin-feed-footer')
    if (savedFields.has('coverFile') || line === 'appinn') await visible('.platform-feed-cover')
    if (line === 'juejin') await visible('.juejin-feed-layout .preview-summary')
    return
  }
  if (scene === 'feed' && line === 'zhihu') {
    await visible('.zhihu-feed-layout .preview-summary')
    await visible('.preview-actions-answer')
    return
  }
  await visible('.outbox-block-body')
  if (line === 'zhihu' || line === 'sspai' || line === 'juejin') await visible('.preview-actions')
  if (line === 'v2ex') await visible('.v2ex-reply-entry')
  if (savedFields.has('tags') && line !== 'appinn') await visible('.preview-tags')
}

async function expectPhoneActionsWithinScreen(page: Page, line: Line): Promise<void> {
  if (['sspai', 'v2ex', 'juejin', 'appinn'].includes(line)) return
  const offenders = await page.locator('.device-phone:visible').first().evaluate((phone) => {
    const screen = phone.querySelector('.device-screen')?.getBoundingClientRect()
    if (!screen) return ['缺少手机屏幕']
    const groups = phone.querySelectorAll('.social-actions, .preview-dock, .preview-main-tabs, .film-phone-actions, .film-channel-bar, .note-detail-actions, .wechat-pic-actions')
    const bad: string[] = []
    for (const group of groups) {
      for (const button of group.querySelectorAll<HTMLElement>('button')) {
        const rect = button.getBoundingClientRect()
        if (rect.width <= 0 || rect.height <= 0) continue
        if (rect.left < screen.left - 1 || rect.right > screen.right + 1) {
          bad.push(`${button.getAttribute('aria-label') ?? button.textContent?.trim() ?? '未命名按钮'}:${Math.round(rect.left - screen.left)}/${Math.round(rect.right - screen.left)} screen=${screen.left.toFixed(1)}..${screen.right.toFixed(1)} btn=${rect.left.toFixed(1)}..${rect.right.toFixed(1)} phone=${phone.className} scene=${phone.querySelector('.preview-scene')?.children[0]?.getAttribute('class')}`)
        }
      }
    }
    return bad
  })
  expect(offenders, `${line} 的主要操作按钮应完整位于手机屏幕内`).toEqual([])
}

type PhoneScaleBaseline = { title: number; icon?: number }

async function readPhoneScale(page: Page, line: Line): Promise<PhoneScaleBaseline | null> {
  if (['sspai', 'v2ex', 'juejin', 'appinn'].includes(line)) return null
  return page.locator('.device-phone:visible').first().evaluate((phone) => {
    const screen = phone.querySelector('.device-screen')?.getBoundingClientRect()
    const title = phone.querySelector<HTMLElement>('.film-phone-desc, .feed-card-title, .home-row-title, .phone-title, h1, h2, .platform-title')
    const icon = phone.querySelector<SVGSVGElement>('.social-actions svg, .film-phone-actions .film-action svg, .preview-dock svg, .note-detail-actions svg')
    if (!screen?.width || !title) return null
    const titleRect = title.getBoundingClientRect()
    const iconRect = icon?.getBoundingClientRect()
    return {
      title: titleRect.height / screen.width,
      icon: iconRect?.width ? iconRect.width / screen.width : undefined,
    }
  })
}

async function expectSamePhoneScale(page: Page, line: Line, baseline: PhoneScaleBaseline): Promise<void> {
  const actual = await readPhoneScale(page, line)
  expect(actual, `${line} 应能测量标题和操作图标`).not.toBeNull()
  expect(Math.abs(actual!.title - baseline.title), `${line} 标题与屏幕的比例不应随栏宽改变`).toBeLessThanOrEqual(0.01)
  if (baseline.icon !== undefined && actual!.icon !== undefined) {
    expect(Math.abs(actual!.icon - baseline.icon), `${line} 操作图标与屏幕的比例不应随栏宽改变`).toBeLessThanOrEqual(0.005)
  }
}

async function expectReadableGeometry(page: Page, line: Line, scene: PreviewScene, root: Locator): Promise<void> {
  await expectNoPageOverflow(page)
  await expectPhoneActionsWithinScreen(page, line)
  const duplicateNames = await root.evaluate((element) => {
    const groups = element.querySelectorAll([
      '.social-actions',
      '.film-phone-actions',
      '.note-detail-actions',
      '.wechat-pic-actions',
      '.wechat-article-action-group',
      '.zhihu-detail-actions',
    ].join(', '))
    const duplicates: string[] = []
    for (const group of groups) {
      const names = [...group.querySelectorAll('button')].map((button) => button.getAttribute('aria-label') ?? button.textContent?.trim() ?? '')
      const repeated = names.filter((name, index) => name && names.indexOf(name) !== index)
      if (repeated.length) duplicates.push(...new Set(repeated))
    }
    return [...new Set(duplicates)]
  })
  expect(duplicateNames, `${line}/${scene} 同一操作组内不应有重名按钮`).toEqual([])
  const overlappingActions = await root.evaluate((element) => {
    const containers = element.querySelectorAll([
      '.social-nav-actions',
      '.social-actions',
      '.preview-actions',
      '.film-phone-actions',
      '.note-detail-actions',
      '.wechat-pic-action-group',
      '.wechat-article-action-group',
      '.zhihu-detail-actions',
    ].join(', '))
    const issues: string[] = []
    for (const container of containers) {
      const buttons = [...container.querySelectorAll<HTMLElement>('button')].filter((button) => {
        const rect = button.getBoundingClientRect()
        const style = getComputedStyle(button)
        return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden'
      })
      const label = (button: HTMLElement) => button.getAttribute('aria-label') ?? button.textContent?.trim() ?? '按钮'
      for (let index = 0; index < buttons.length; index += 1) {
        for (let pair = index + 1; pair < buttons.length; pair += 1) {
          const a = buttons[index].getBoundingClientRect()
          const b = buttons[pair].getBoundingClientRect()
          const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left)
          const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top)
          if (overlapX > 0.5 && overlapY > 0.5) issues.push(`${label(buttons[index])} 与 ${label(buttons[pair])}`)
        }
      }
    }
    return issues
  })
  expect(overlappingActions, `${line}/${scene} 操作按钮不应互相重叠`).toEqual([])
  if (line !== 'douyin' && line !== 'wechat-channels') return
  const overlap = await root.evaluate((element) => {
    // 抖音和视频号把发布说明与话题内联进同一段截断的描述；行内子节点的盒子仍会报告被裁掉的换行碎片，这里直接量描述段本身。
    const desc = element.querySelector<HTMLElement>('.film-phone-desc')
    const textElements: HTMLElement[] = [desc, ...element.querySelectorAll<HTMLElement>('.film-phone-copy .preview-location, .film-phone-time')].filter((node): node is HTMLElement => node instanceof HTMLElement)
    const visibleText = { left: Number.POSITIVE_INFINITY, top: Number.POSITIVE_INFINITY, right: 0, bottom: 0 }
    const parts: unknown[] = []
    for (const node of textElements) {
      const rect = node.getBoundingClientRect()
      if (rect.width <= 0 || rect.height <= 0) continue
      visibleText.left = Math.min(visibleText.left, rect.left)
      visibleText.top = Math.min(visibleText.top, rect.top)
      visibleText.right = Math.max(visibleText.right, rect.right)
      visibleText.bottom = Math.max(visibleText.bottom, rect.bottom)
      parts.push({ class: node.className, y: Math.round(rect.y), bottom: Math.round(rect.bottom) })
    }
    const textRect = visibleText.right > visibleText.left ? visibleText : undefined
    const bar = element.querySelector('.film-phone-bar')?.getBoundingClientRect()
    const rail = element.querySelector('.film-phone-actions')?.getBoundingClientRect()
    const tabs = element.querySelector('.film-main-tabs')?.getBoundingClientRect()
    type Box = Pick<DOMRect, 'left' | 'right' | 'top' | 'bottom'>
    const intersects = (a: Box | undefined, b: Box | undefined) => Boolean(a && b &&
      a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top)
    const rect = (value: DOMRect | undefined) => value ? {
      x: Math.round(value.x), y: Math.round(value.y), width: Math.round(value.width), height: Math.round(value.height),
    } : undefined
    return {
      overlap: { bar: intersects(textRect, bar), rail: intersects(textRect, rail), tabs: intersects(textRect, tabs) },
      rects: { text: textRect, parts, bar: rect(bar), rail: rect(rail), tabs: rect(tabs) },
    }
  })
  expect(overlap.overlap, `${line}/${scene} 文案与操作区重叠：${JSON.stringify(overlap.rects)}`).toEqual({ bar: false, rail: false, tabs: false })
}

async function expectNoPageOverflow(page: Page): Promise<SceneEvidence['overflow']> {
  const overflow = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
    documentClientWidth: document.documentElement.clientWidth,
  }))
  expect(
    overflow.scrollWidth,
    `页面不应横向溢出：scrollWidth=${overflow.scrollWidth}, innerWidth=${overflow.innerWidth}`,
  ).toBeLessThanOrEqual(overflow.innerWidth + 1)
  return overflow
}

async function collectGeometry(page: Page, line: Line, scene: PreviewScene): Promise<unknown> {
  const groups = [
    { key: 'device-shell', selector: '.device-phone, .device-browser' },
    { key: 'device-screen', selector: '.device-screen' },
    {
      key: 'platform-root',
      selector: `[data-platform="${line}"][data-preview-scene="${scene}"], .phone.preview-article`,
    },
    {
      key: 'author',
      selector: '.preview-author, .film-phone-account, .film-phone-author, .home-card-head, .phone-meta, .v2ex-topic-meta',
    },
    {
      key: 'title',
      selector: '.phone-title, .note-preview-copy h2, .outbox-block-preview h2, .feed-card-title, .home-row-title, .share-title',
    },
    {
      key: 'body',
      selector: '.phone-body, .outbox-block-body, .outbox-preview-text, .preview-post-content, .note-preview-copy, .preview-feed-body, .film-phone-copy, .v2ex-topic-row',
    },
    { key: 'image', selector: 'img' },
    { key: 'video', selector: 'video' },
    {
      key: 'actions',
      selector: '.preview-actions, .social-actions, .film-phone-actions, .v2ex-reply-entry',
    },
    { key: 'time', selector: 'time, .phone-meta, .film-phone-time, .v2ex-topic-meta time' },
    { key: 'digest', selector: '.share-digest, .preview-summary, .feed-card-digest' },
  ]
  if (line === 'zhihu' && scene === 'feed') groups.push({ key: 'zhihu-channels', selector: '.zhihu-feed-channels .preview-action-button, .zhihu-feed-channels .preview-action-text' })
  if (line === 'zhihu' && scene === 'detail') groups.push({ key: 'zhihu-detail-dock', selector: '.zhihu-detail-actions > *, .zhihu-detail-actions .preview-action-button' })
  if (line === 'xiaohongshu' && scene === 'feed') groups.push({ key: 'xhs-feed-cards', selector: '.note-feed-card' }, { key: 'xhs-main-tabs', selector: '.xhs-main-tabs .preview-action-button' })
  if (line === 'xiaohongshu' && scene === 'detail') groups.push({ key: 'xhs-detail-dock', selector: '.note-detail-actions > *' })
  if (line === 'weibo' && scene === 'feed') groups.push({ key: 'weibo-main-tabs', selector: '.weibo-main-tabs .preview-action-button' }, { key: 'weibo-feed-actions', selector: '.social-actions-weibo .social-action' })

  return page.evaluate(({ line, scene, groups }) => {
    const preview = document.querySelector('#desk-preview') ?? document.body
    const visible = (element: Element) => element.getClientRects().length > 0
    const round = (value: number) => Math.round(value * 100) / 100

    return {
      line,
      scene,
      viewport: {
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        scrollWidth: document.documentElement.scrollWidth,
        scrollHeight: document.documentElement.scrollHeight,
      },
      groups: groups.map((group) => {
        const elements = [...preview.querySelectorAll(group.selector)]
          .filter(visible)
          .slice(0, 8)
          .map((element) => {
            const style = getComputedStyle(element)
            const rect = element.getBoundingClientRect()
            const media = element as HTMLImageElement | HTMLVideoElement
            return {
              tag: element.tagName.toLowerCase(),
              class: element.getAttribute('class') ?? '',
              dataPlatform: element.getAttribute('data-platform') ?? undefined,
              dataScene: element.getAttribute('data-preview-scene') ?? undefined,
              x: round(rect.x),
              y: round(rect.y),
              w: round(rect.width),
              h: round(rect.height),
              fontSize: style.fontSize,
              lineHeight: style.lineHeight,
              fontWeight: style.fontWeight,
              color: style.color,
              text: (element.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 160),
              src: media.currentSrc || media.src || undefined,
              naturalWidth: element instanceof HTMLImageElement ? element.naturalWidth : undefined,
              readyState: element instanceof HTMLVideoElement ? element.readyState : undefined,
            }
          })
        return elements.length > 0
          ? { key: group.key, selector: group.selector, missing: false, elements }
          : { key: group.key, selector: group.selector, missing: true, elements: [] }
      }),
    }
  }, { line, scene, groups })
}

function detailExpectedText(line: Line, savedFields: Set<string>): string[] {
  const expected: string[] = []
  const add = (field: string, text: string) => {
    if (savedFields.has(field)) expected.push(text)
  }
  add('node', NODE)
  add('category', line === 'juejin' ? '前端' : '效率')
  if (savedFields.has('tags')) expected.push('React', '效率')
  add('declaration', DECLARATION)
  add('websiteUrl', WEBSITE_URL)
  add('price', PRICE)
  add('topics', `#${TOPIC}`)
  add('location', LOCATION)
  return expected
}

const platformEntries = Object.entries(PLATFORM_CONTENT) as [string, PlatformContentProfile][]

for (const [line, profile] of platformEntries) {
  test(`${line}：${profile.previewScenes.length} 个声明场景的内容、溢出与几何证据`, async ({ page }) => {
    test.setTimeout(180_000)
    const report: PlatformReport = {
      line,
      scenesDeclared: profile.previewScenes,
      id: '',
      route: '',
      status: 'running',
      savedFields: [],
      warnings: [],
      assets: {},
      boundaryChecks: { longNarrow: 0, longMobile: 0, emptyNarrow: 0 },
      video: profile.fields.includes('video') ? 'uploaded' : 'not-applicable',
      errors: [],
      scenes: [],
    }
    reports.set(line, report)

    const draft = await createDraft(page, line)
    report.id = draft.id
    report.route = routeFor(line, profile.shape, draft.id)

    try {
      await seedDraft(page, line, draft.id, draft.revision)
    } catch (error) {
      report.status = 'failed'
      report.errors.push(`Seed：${errorText(error)}`)
      writeEvidence()
      throw error
    }

    const accountResponse = await reliableGet(page, `/api/account/${line}`, { headers: { origin: e2eOrigin() } })
    expect(accountResponse.ok(), `读取 ${line} 平台账号：HTTP ${accountResponse.status()}`).toBe(true)
    const account = await accountResponse.json() as { name?: string }
    const identityName = account.name
    report.identityName = identityName || undefined
    expect(identityName, `${line} 测试账号资料应存在`).toBe('预览测试账号')

    await page.addInitScript(() => {
      localStorage.removeItem('studio-preview-width')
    })
    const consoleErrors: string[] = []
    page.on('console', (message) => {
      if (message.type() === 'error' && !message.location().url.includes('favicon')) {
        consoleErrors.push(`${message.text()} @ ${message.location().url}`)
      }
    })
    page.on('pageerror', (error) => consoleErrors.push(error.message))

    let publishedAt = PUBLISHED_TIME
    await page.route(`${apiPath(line)}/${encodeURIComponent(draft.id)}`, async (route) => {
      const response = await route.fetch()
      if (route.request().method() !== 'GET') {
        await route.fulfill({ response })
        return
      }
      const json = await response.json() as Record<string, unknown>
      json.publishedAt = publishedAt
      if (line === 'wechat-channels') {
        json.ship = { ...(json.ship as Record<string, unknown> | undefined), 'wechat-channels': { url: '', stats: CHANNELS_STATS } }
      }
      await route.fulfill({ response, json })
    })

    await page.goto(`${e2eOrigin()}${report.route}`, { waitUntil: 'domcontentloaded' })
    await expect(page.locator('#desk-preview')).toBeVisible({ timeout: 20_000 })
    await expect(page.locator('.outbox-scene-switch button').first()).toBeVisible({ timeout: 20_000 })
    expect(await page.evaluate(() => new Date().toISOString())).toBe('2026-12-04T04:00:00.000Z')

    const savedFields = new Set(report.savedFields)
    const publicTitle = profile.titleRole !== 'internal'
    const detailText = detailExpectedText(line, savedFields)
    const scaleBaselines = new Map<PreviewScene, PhoneScaleBaseline>()

    for (const scene of profile.previewScenes) {
      const evidence: SceneEvidence = {
        scene,
        label: sceneLabel(scene),
        status: 'passed',
        evidenceLevel: ['sspai', 'v2ex', 'juejin', 'appinn'].includes(line)
          ? '实测几何'
          : NATIVE_COMPARED_SCENES.has(`${line}/${scene}`) ? '关键节点已按真机换算比对' : '截图比例，待真机确认',
      }
      report.scenes.push(evidence)
      let failure: unknown

      try {
        const root = await selectScene(page, line, scene)
        if (scene === 'body' || (scene === 'detail' && ['zhihu', 'xiaohongshu', 'weibo'].includes(line))) await expectDockAtBottom(line, root)
        await expectMainTabsAtBottom(line, scene, root)

        if (profile.shape === 'video') {
          // 抖音与视频号信息流/详情的视频下方只显示发布说明与话题，短标题只在搜索等入口出现。
          await expect(root).not.toContainText(TITLE)
        } else if (publicTitle) {
          await expect(root).toContainText(TITLE)
        } else {
          await expect(root).toContainText(BODY)
        }

        if (scene === 'detail') {
          if (profile.shape === 'article' || profile.shape === 'answer') {
            await expect(root).toContainText(BODY)
          } else if (profile.shape === 'note') {
            await expect(root).toContainText(BODY)
          } else if (profile.shape === 'video' && savedFields.has('caption')) {
            await expect(root).toContainText(CAPTION)
          }
          for (const text of detailText) await expect(root).toContainText(text)
        }

        if (scene === 'feed' && profile.shape === 'video' && savedFields.has('caption')) {
          await expect(root).toContainText(CAPTION)
        }
        if (scene === 'feed' && profile.shape === 'answer') {
          await expect(root).toContainText(BODY)
        }
        // 少数派当前首页普通文章卡不展示摘要；其余有摘要字段的列表才检查摘要。
        if (scene === 'feed' && savedFields.has('summary') && line !== 'sspai') {
          await expect(root.locator('.preview-summary')).toContainText(SUMMARY)
        }
        if (scene === 'share' && savedFields.has('digest')) {
          await expect(root.locator('.share-digest')).toHaveText(DIGEST)
        }
        if (scene === 'body' && savedFields.has('sourceUrl')) {
          await expect(root.locator('.phone-source-link')).toHaveAttribute('href', WEBSITE_URL)
        }
        if (scene === 'node-list' && savedFields.has('node')) {
          await expect(root).toContainText(NODE)
        }
        if (profile.shape === 'video') {
          const film = root.locator('video').first()
          await expect(film).toBeVisible()
          await expect.poll(() => film.evaluate((element: HTMLVideoElement) => element.readyState)).toBeGreaterThanOrEqual(1)
          expect(await film.evaluate((element: HTMLVideoElement) => element.videoWidth)).toBeGreaterThan(0)
          if (savedFields.has('topics')) await expect(root).toContainText(`#${TOPIC}`)
          if (savedFields.has('location')) await expect(root).toContainText(LOCATION)
          const calendarDate = line === 'douyin' && scene === 'detail'
          await expect(root.locator('.film-phone-time')).toContainText(calendarDate ? '2026-11-20' : '11月20日')
          if (line === 'douyin') {
            await expect(root.locator('.film-main-tabs')).toHaveCount(scene === 'feed' ? 1 : 0)
            await expect(root.locator('.film-fullscreen-entry')).toHaveCount(0)
            await expect(root.locator('.film-detail-search')).toHaveCount(scene === 'detail' ? 1 : 0)
            await expect(root.locator('.film-detail-comment')).toHaveCount(scene === 'detail' ? 1 : 0)
            const actionBoxes = await root.locator('.film-phone-actions .film-action').evaluateAll((nodes) => {
              const screen = (nodes[0].closest('.device-screen') as HTMLElement).getBoundingClientRect()
              return nodes.map((node) => {
                const rect = node.getBoundingClientRect()
                return { center: rect.left + rect.width / 2 - screen.left, screenWidth: screen.width }
              })
            })
            const safeArea = await root.evaluate((node: HTMLElement, currentScene: PreviewScene) => {
              const screen = (node.closest('.device-screen') as HTMLElement).getBoundingClientRect()
              const dock = node.querySelector(currentScene === 'feed' ? '.film-main-tabs' : '.film-detail-comment') as HTMLElement
              const dockRect = dock.getBoundingClientRect()
              const style = getComputedStyle(dock)
              if (currentScene === 'detail') {
                const input = dock.querySelector('.preview-comment-entry') as HTMLElement
                const inputRect = input.getBoundingClientRect()
                return {
                  screenWidth: screen.width,
                  inputBottom: screen.bottom - inputRect.bottom,
                  inputHeight: inputRect.height,
                  dockBottom: screen.bottom - dockRect.bottom,
                }
              }
              return {
                screenWidth: screen.width,
                navigationHeight: dockRect.height - Number.parseFloat(style.paddingBottom),
                safeInset: Number.parseFloat(style.paddingBottom),
                dockBottom: screen.bottom - dockRect.bottom,
              }
            }, scene)
            expect(safeArea.dockBottom, '抖音底部栏应贴住预览内容底边').toBeLessThanOrEqual(2)
            if (scene === 'detail') {
              expectNativeMetric(safeArea.inputBottom!, safeArea.screenWidth, 4, '抖音详情输入框距内容底边')
              expectNativeMetric(safeArea.inputHeight!, safeArea.screenWidth, 40, '抖音详情输入框高度')
            } else {
              expectNativeMetric(safeArea.navigationHeight!, safeArea.screenWidth, 48, '抖音底部导航点击区高度')
              expectNativeMetric(safeArea.safeInset!, safeArea.screenWidth, 22, '抖音系统手势区预留')
            }
            expect(actionBoxes).toHaveLength(4)
            actionBoxes.forEach((box, index) => {
              expectNativeMetric(box.center, box.screenWidth, 330, `抖音${scene === 'detail' ? '详情' : '信息流'}第 ${index + 1} 个操作中心`)
            })
            if (scene === 'detail') {
              await expect(root.locator('.film-detail-search-placeholder')).toHaveText('搜你想看的')
              await expect(root.locator('.film-detail-search-submit')).toHaveText('搜索')
              const [dateBox, commentBox, copyGeometry] = await Promise.all([
              root.locator('.film-phone-time').boundingBox(),
              root.locator('.film-detail-comment').boundingBox(),
              root.locator('.film-phone-copy').evaluate((node: HTMLElement) => {
                const rect = node.getBoundingClientRect()
                const style = getComputedStyle(node)
                return { y: rect.y, bottom: rect.bottom, height: rect.height, paddingBottom: style.paddingBottom }
              }),
            ])
            expect(dateBox && commentBox, '抖音详情日期和评论条应有几何区域').toBeTruthy()
            expect(dateBox!.y + dateBox!.height, `抖音详情日期不应被评论条遮住：${JSON.stringify({ dateBox, commentBox, copyGeometry })}`).toBeLessThanOrEqual(commentBox!.y + 1)
            const commentLeft = await root.locator('.film-detail-comment .preview-comment-entry').evaluate((node: HTMLElement) => {
                const rect = node.getBoundingClientRect()
                const screen = (node.closest('.device-screen') as HTMLElement).getBoundingClientRect()
                return { left: rect.left - screen.left, screenWidth: screen.width }
              })
              expectNativeMetric(commentLeft.left, commentLeft.screenWidth, 28, '抖音详情评论输入左缘')
            } else {
              await expect(root.locator('.film-douyin-channels .preview-action-text')).toHaveText(['精选', '热点', '团购', '关注', '推荐'])
              const channelBoxes = await root.locator('.film-douyin-channels button').evaluateAll((nodes) => {
                const screen = (nodes[0].closest('.device-screen') as HTMLElement).getBoundingClientRect()
                return nodes.map((node) => {
                  const rect = node.getBoundingClientRect()
                  return { center: rect.left + rect.width / 2 - screen.left, screenWidth: screen.width }
                })
              })
              const channelCenters = [101, 147, 193, 239, 285]
              channelCenters.forEach((center, index) => {
                expectNativeMetric(channelBoxes[index].center, channelBoxes[index].screenWidth, center, `抖音频道第 ${index + 1} 项中心`)
              })
              const tabBoxes = await root.locator('.film-main-tabs > button').evaluateAll((nodes) => {
                const screen = (nodes[0].closest('.device-screen') as HTMLElement).getBoundingClientRect()
                return nodes.map((node) => {
                  const rect = node.getBoundingClientRect()
                  return { center: rect.left + rect.width / 2 - screen.left, screenWidth: screen.width }
                })
              })
              expect(tabBoxes).toHaveLength(5)
              const tabCenters = [36, 108, 180, 252, 324]
              tabCenters.forEach((center, index) => {
                expectNativeMetric(tabBoxes[index].center, tabBoxes[index].screenWidth, center, `抖音底部导航第 ${index + 1} 项中心`)
              })
              await expectMainTabsAtBottom(line, scene, root)
            }
            await expect(root.locator('[data-preview-action="douyin-like"] [data-preview-icon="douyin-heart"]'), '抖音赞应为实心心形').toBeVisible()
            await expect(root.locator('[data-preview-action="douyin-comments"] [data-preview-icon="douyin-comment"]'), '抖音评论应为三点镂空圆气泡').toBeVisible()
            await expect(root.locator('[data-preview-action="douyin-save"] [data-preview-icon="douyin-star"]'), '抖音收藏应为实心五角星').toBeVisible()
            await expect(root.locator('[data-preview-action="douyin-share"] [data-preview-icon="curved-share"]'), '抖音分享应为回弯箭头').toBeVisible()
            await expect(root.locator('.film-phone-actions .film-action svg.lucide'), '抖音右侧栏动作图标不应混用通用描边图标').toHaveCount(0)
            const authorFollow = root.locator('.film-phone-rail-avatar')
            await expect(authorFollow).toHaveAttribute('aria-pressed', 'false')
            await authorFollow.click()
            await expect(authorFollow).toHaveAttribute('aria-pressed', 'true')
            await authorFollow.click()
            await expect(authorFollow).toHaveAttribute('aria-pressed', 'false')
            if (scene === 'detail') {
              const video = root.locator('.film-video')
              const beforePaused = await video.evaluate((node: HTMLVideoElement) => node.paused)
              await video.click()
              await expect.poll(() => video.evaluate((node: HTMLVideoElement) => node.paused)).toBe(!beforePaused)
              expect(await page.evaluate(() => document.activeElement?.closest('[data-edit]')?.getAttribute('data-edit'))).not.toBe('field.cut')
              const fieldTargets = [
                ['.film-phone-meta', 'field.caption'],
                ['.film-phone-copy .preview-topics', 'field.topics'],
                ['.film-phone-copy .preview-location', 'field.meta.location'],
              ] as const
              for (const [selector, anchor] of fieldTargets) {
                await root.locator(selector).click()
                const focusedAnchor = await page.evaluate(() => document.activeElement?.closest('[data-edit]')?.getAttribute('data-edit'))
                expect(focusedAnchor, `点击抖音预览 ${selector} 应定位到 ${anchor}`).toBe(anchor)
              }
            }
          } else {
            await expect(root.locator('.film-channel-tabs')).toHaveCount(scene === 'feed' ? 1 : 0)
            await expect(root.locator('[data-preview-action="channels-pip"]')).toBeVisible()
            // 视频号底栏按实机：拇指赞、弧形转发箭头、心形喜欢、左下尖尾圆角气泡评论
            for (const [action, icon] of [['channels-thumb', 'channels-thumb'], ['channels-share', 'channels-share'], ['channels-heart', 'channels-heart'], ['channels-comments', 'channels-comment']] as const) {
              await expect(root.locator(`[data-preview-action="${action}"] [data-preview-icon="${icon}"]`), `视频号 ${action} 应为真机同款图标`).toBeVisible()
            }
            await expect(root.locator('.film-phone-actions svg.lucide'), '视频号底栏不应混用通用图标').toHaveCount(0)
            const channelsBar = await root.evaluate((node: HTMLElement) => {
              const phone = (node.matches('.film-phone') ? node : node.querySelector('.film-phone')) as HTMLElement
              const avatar = phone.querySelector('.film-phone-author-avatar') as HTMLElement
              const icon = phone.querySelector('.film-phone-actions .film-action svg') as SVGElement
              const phoneRect = phone.getBoundingClientRect()
              const avatarRect = avatar.getBoundingClientRect()
              const iconRect = icon.getBoundingClientRect()
              const buttonNodes = [...phone.querySelectorAll<HTMLElement>('.film-phone-actions .film-action')]
              const buttons = buttonNodes.map((button) => {
                const rect = button.getBoundingClientRect()
                return { width: rect.width, height: rect.height, centerY: rect.top + rect.height / 2 }
              })
              return {
                screenWidth: phoneRect.width,
                avatarWidth: avatarRect.width,
                avatarLeft: avatarRect.left - phoneRect.left,
                avatarBottom: phoneRect.bottom - avatarRect.bottom,
                avatarCenterY: avatarRect.top + avatarRect.height / 2,
                iconTopDelta: iconRect.top - avatarRect.top,
                actionBottom: phoneRect.bottom - Math.max(...buttons.map((button) => button.centerY + button.height / 2)),
                actionRight: phoneRect.right - Math.max(...buttonNodes.map((button) => button.getBoundingClientRect().right)),
                buttons,
              }
            })
            const channelsDp = (value: number) => value * 360 / channelsBar.screenWidth
            expect(Math.abs(channelsDp(channelsBar.avatarWidth) - 39.7), `视频号头像直径（同版本节点）：${JSON.stringify(channelsBar)}`).toBeLessThanOrEqual(2)
            expect(Math.abs(channelsDp(channelsBar.avatarLeft) - 14.3), `视频号头像左边距：${JSON.stringify(channelsBar)}`).toBeLessThanOrEqual(2)
            expect(Math.abs(channelsDp(channelsBar.avatarBottom) - (scene === 'detail' ? 49 : 27)), `视频号头像底边距（同版本节点）：${JSON.stringify(channelsBar)}`).toBeLessThanOrEqual(2)
            expect(channelsBar.buttons).toHaveLength(4)
            for (const button of channelsBar.buttons) {
              expect(Math.abs(channelsDp(button.width) - 48), `视频号操作项宽度：${JSON.stringify(channelsBar)}`).toBeLessThanOrEqual(2)
              expect(Math.abs(channelsDp(button.height) - 46.3), `视频号操作项高度：${JSON.stringify(channelsBar)}`).toBeLessThanOrEqual(2)
              expect(Math.abs(channelsDp(button.centerY - channelsBar.avatarCenterY)), `视频号头像与操作项应垂直居中：${JSON.stringify(channelsBar)}`).toBeLessThanOrEqual(2)
            }
            expect(Math.abs(channelsDp(channelsBar.actionBottom) - (scene === 'detail' ? 45.7 : 23.7)), `视频号操作组底边距：${JSON.stringify(channelsBar)}`).toBeLessThanOrEqual(2)
            expect(Math.abs(channelsDp(channelsBar.actionRight) - 6), `视频号操作组右边距：${JSON.stringify(channelsBar)}`).toBeLessThanOrEqual(2)
            expect(Math.abs(channelsDp(channelsBar.iconTopDelta) + 3.3), `视频号图标顶部与头像的位置：${JSON.stringify(channelsBar)}`).toBeLessThanOrEqual(2)
            await expect(root.locator('.film-phone-follow')).toHaveCount(scene === 'feed' ? 1 : 0)
            if (scene === 'feed') {
              await expect(root.locator('[data-preview-action="channels-feed-search"]')).toBeVisible()
              await expect(root.locator('[data-preview-action="channels-feed-account"]')).toBeVisible()
              await expect(root.locator('.film-channel-tabs [data-active="true"]')).toHaveText('推荐')
              await expect(root.locator('[data-preview-action="channels-channel-朋友"] svg')).toBeVisible()
            }
            // 视频号排版契约：顶栏 44dp、标签 15dp（朋友心形在字后、同字号）、下划线 49.7×1.7dp、
            // 描述 15/19.5dp 两行截断且发布说明/话题内联、短标题不进描述、底栏 14dp 昵称与 2dp 头像白环、24dp 操作图标。
            const channelsType = await root.evaluate((node: HTMLElement) => {
              const phone = (node.matches('.film-phone') ? node : node.querySelector('.film-phone')) as HTMLElement
              const phoneBox = phone.getBoundingClientRect()
              const box = (selector: string) => {
                const el = phone.querySelector(selector)
                if (!el) return undefined
                const rect = el.getBoundingClientRect()
                return {
                  center: rect.left + rect.width / 2 - phoneBox.left,
                  bottom: phoneBox.bottom - rect.bottom,
                  width: rect.width,
                  height: rect.height,
                }
              }
              const desc = phone.querySelector<HTMLElement>('.film-phone-desc')
              const descStyle = desc ? getComputedStyle(desc) : undefined
              const activeTab = phone.querySelector<HTMLElement>('.film-channel-tabs [data-active="true"]')
              const activeAfter = activeTab ? getComputedStyle(activeTab, '::after') : undefined
              const friends = phone.querySelector<HTMLElement>('[data-preview-action="channels-channel-朋友"]')
              const friendsText = friends?.querySelector<HTMLElement>('.preview-action-text')
              const friendsIcon = friends?.querySelector('svg')
              const firstTab = phone.querySelector<HTMLElement>('.film-channel-tabs button')
              const meta = desc?.querySelector<HTMLElement>('.film-phone-meta')
              const topics = desc?.querySelector<HTMLElement>('.preview-topics')
              const copy = phone.querySelector<HTMLElement>('.film-phone-copy')
              const time = phone.querySelector<HTMLElement>('.film-phone-time')
              const name = phone.querySelector<HTMLElement>('.film-phone-author-name')
              const avatar = phone.querySelector<HTMLElement>('.film-phone-author-avatar')
              const tabs = box('.film-channel-tabs')
              return {
                screenWidth: phoneBox.width,
                navHeight: box('.film-detail-nav')?.height,
                tabsCenter: tabs?.center,
                tabsFont: firstTab ? parseFloat(getComputedStyle(firstTab).fontSize) : undefined,
                underlineWidth: activeAfter ? parseFloat(activeAfter.width) : undefined,
                underlineHeight: activeAfter ? parseFloat(activeAfter.height) : undefined,
                searchCenter: box('[data-preview-action="channels-feed-search"]')?.center,
                accountCenter: box('[data-preview-action="channels-feed-account"]')?.center,
                friendsTextBeforeIcon: friendsText && friendsIcon ? Boolean(friendsText.compareDocumentPosition(friendsIcon) & Node.DOCUMENT_POSITION_FOLLOWING) : false,
                friendsFont: friendsText ? parseFloat(getComputedStyle(friendsText).fontSize) : undefined,
                descClamp: descStyle?.webkitLineClamp,
                descFont: descStyle ? parseFloat(descStyle.fontSize) : undefined,
                descLineHeight: descStyle ? parseFloat(descStyle.lineHeight) : undefined,
                descMetaDisplay: meta ? getComputedStyle(meta).display : undefined,
                descTopics: topics?.textContent ?? '',
                copyPaddingBottom: copy ? parseFloat(getComputedStyle(copy).paddingBottom) : undefined,
                timeBottom: time && getComputedStyle(time).display !== 'none' ? box('.film-phone-time')?.bottom : undefined,
                timeFont: time ? parseFloat(getComputedStyle(time).fontSize) : undefined,
                nameFont: name ? parseFloat(getComputedStyle(name).fontSize) : undefined,
                nameColor: name ? getComputedStyle(name).color : undefined,
                descColor: desc ? descStyle?.color : undefined,
                iconColor: phone.querySelector('.film-phone-actions .film-action svg') ? getComputedStyle(phone.querySelector('.film-phone-actions .film-action svg') as Element).color : undefined,
                timeColor: time ? getComputedStyle(time).color : undefined,
                avatarBorder: avatar ? parseFloat(getComputedStyle(avatar).borderTopWidth) : undefined,
                actionIcon: box('.film-phone-actions .film-action svg')?.width,
                actionStroke: phone.querySelector('.film-phone-actions .film-action svg') ? parseFloat(getComputedStyle(phone.querySelector('.film-phone-actions .film-action svg') as Element).strokeWidth) : undefined,
                counts: [...phone.querySelectorAll<HTMLElement>('.film-phone-actions .film-action-count')].map((node) => node.textContent),
                countFont: phone.querySelector<HTMLElement>('.film-phone-actions .film-action-count') ? parseFloat(getComputedStyle(phone.querySelector<HTMLElement>('.film-phone-actions .film-action-count') as HTMLElement).fontSize) : undefined,
                countColor: phone.querySelector<HTMLElement>('.film-phone-actions .film-action-count') ? getComputedStyle(phone.querySelector<HTMLElement>('.film-phone-actions .film-action-count') as HTMLElement).color : undefined,
                friends: phone.querySelector<HTMLElement>('.film-phone-author-sub')?.textContent ?? undefined,
                subFont: phone.querySelector<HTMLElement>('.film-phone-author-sub') ? parseFloat(getComputedStyle(phone.querySelector<HTMLElement>('.film-phone-author-sub') as HTMLElement).fontSize) : undefined,
              }
            })
            const typeDp = (value: number | undefined) => (value ?? 0) * 360 / channelsType.screenWidth
            expect(Math.abs(typeDp(channelsType.navHeight) - 44), `视频号顶栏高度：${JSON.stringify(channelsType)}`).toBeLessThanOrEqual(1.5)
            expect(Math.abs(typeDp(channelsType.descFont) - 15), `视频号描述字号应为 15dp：${JSON.stringify(channelsType)}`).toBeLessThanOrEqual(0.6)
            expect(Math.abs(typeDp(channelsType.descLineHeight) - 19.5), `视频号描述行高应为 19.5dp：${JSON.stringify(channelsType)}`).toBeLessThanOrEqual(0.8)
            expect(channelsType.descClamp, '视频号描述应为两行截断').toBe('2')
            expect(channelsType.descMetaDisplay, '视频号发布说明应与话题内联为同一段').toBe('inline')
            expect(channelsType.descTopics, '视频号话题应按 #A#B 连续书写').toBe(`#${TOPIC}`)
            if (scene === 'detail') {
              await expect(root.locator('.film-phone-time'), '视频号详情日期按真机显示年月日长日期').toHaveText('2026年11月20日')
            }
            expect(Math.abs(typeDp(channelsType.nameFont) - 15), `视频号昵称字号应为 15dp：${JSON.stringify(channelsType)}`).toBeLessThanOrEqual(0.6)
            expect(Math.abs(typeDp(channelsType.avatarBorder) - 2), `视频号头像应有 2dp 白色圆环：${JSON.stringify(channelsType)}`).toBeLessThanOrEqual(0.5)
            expect(Math.abs(typeDp(channelsType.actionIcon) - 28), `视频号操作图标盒应为 28dp：${JSON.stringify(channelsType)}`).toBeLessThanOrEqual(0.6)
            expect(Math.abs(typeDp(channelsType.actionStroke) - 1.4), `视频号操作图标描边应为 1.4dp：${JSON.stringify(channelsType)}`).toBeLessThanOrEqual(0.2)
            expect(Math.abs(typeDp(channelsType.countFont) - 12), `视频号互动数量字号应为 12dp：${JSON.stringify(channelsType)}`).toBeLessThanOrEqual(0.6)
            expect(Math.abs(typeDp(channelsType.subFont) - 13), `视频号朋友关注字号应为 13dp：${JSON.stringify(channelsType)}`).toBeLessThanOrEqual(0.6)
            expect(channelsType.counts, '视频号互动数量按发布记录回填的真实数据显示').toEqual(['514', '1410', '399', '39'])
            expect(channelsType.friends, '视频号朋友关注数按发布记录回填的数据显示').toBe('6个朋友关注')
            expect(channelsType.countColor, '视频号互动数量与昵称同为 80% 白').toBe(channelsType.nameColor)
            expect(channelsType.descColor, '视频号描述与昵称同为 80% 白').toBe(channelsType.nameColor)
            expect(channelsType.iconColor, '视频号操作图标与昵称同为 80% 白').toBe(channelsType.nameColor)
            expect(channelsType.timeColor, '视频号详情日期为 50% 白').not.toBe(channelsType.nameColor)
            if (scene === 'feed') {
              expect(Math.abs(typeDp(channelsType.tabsCenter) - 175.3), `视频号信息流标签组中心应在 175.3dp：${JSON.stringify(channelsType)}`).toBeLessThanOrEqual(3)
              expect(Math.abs(typeDp(channelsType.tabsFont) - 15), `视频号标签字号应为 15dp：${JSON.stringify(channelsType)}`).toBeLessThanOrEqual(0.6)
              expect(Math.abs(typeDp(channelsType.friendsFont) - 15), `视频号朋友标签不应被压成小字号：${JSON.stringify(channelsType)}`).toBeLessThanOrEqual(0.6)
              expect(channelsType.friendsTextBeforeIcon, '视频号朋友标签的心形应在文字之后').toBe(true)
              expect(Math.abs(typeDp(channelsType.underlineWidth) - 49.7), `视频号推荐下划线宽度：${JSON.stringify(channelsType)}`).toBeLessThanOrEqual(2)
              expect(Math.abs(typeDp(channelsType.underlineHeight) - 1.7), `视频号推荐下划线高度：${JSON.stringify(channelsType)}`).toBeLessThanOrEqual(0.8)
              expect(Math.abs(typeDp(channelsType.searchCenter) - 290.7), `视频号搜索图标中心：${JSON.stringify(channelsType)}`).toBeLessThanOrEqual(2)
              expect(Math.abs(typeDp(channelsType.accountCenter) - 332), `视频号个人中心图标位置：${JSON.stringify(channelsType)}`).toBeLessThanOrEqual(2)
              expect(Math.abs(typeDp(channelsType.copyPaddingBottom) - 82.5), `视频号信息流描述应贴住底部黑条：${JSON.stringify(channelsType)}`).toBeLessThanOrEqual(1.5)
            } else {
              expect(Math.abs(typeDp(channelsType.copyPaddingBottom) - 102), `视频号详情日期区与进度线间距：${JSON.stringify(channelsType)}`).toBeLessThanOrEqual(1.5)
              expect(Math.abs(typeDp(channelsType.timeFont) - 14), `视频号详情日期字号应为 14dp：${JSON.stringify(channelsType)}`).toBeLessThanOrEqual(0.6)
              expect(Math.abs(typeDp(channelsType.timeBottom) - 102), `视频号详情日期底边位置：${JSON.stringify(channelsType)}`).toBeLessThanOrEqual(1.5)
            }
          }
        }
        if (profile.shape === 'post') {
          await expect(root.locator('.timeline-reply-entry')).toHaveCount(scene === 'detail' && line !== 'weibo' ? 1 : 0)
          const expectedTime = scene === 'detail' && ['x', 'bluesky'].includes(line)
            ? '2026/11/20 09:30'
            : scene === 'detail' && line === 'jike'
              ? copyZh.platformPreview.longCalendarDate(2026, 11, 20)
              : scene === 'detail' && line !== 'mastodon'
                ? '2026-11-20'
                : '11月20日'
          await expect(root.locator('time').first()).toContainText(expectedTime)
          if (line === 'x') {
            await expect(root.locator('.x-app-nav')).toHaveCount(scene === 'feed' ? 1 : 0)
            const xScene = sceneContainer(page, line, scene)
            await expect(xScene.locator('[data-preview-action="x-feed-add-tab"]')).toHaveCount(scene === 'feed' ? 1 : 0)
            await expect(xScene.locator('[data-preview-action="x-post-compose"]')).toHaveCount(scene === 'feed' ? 1 : 0)
            await expect(root.locator('[data-preview-action="x-分享"] svg.lucide-share'), 'X 分享应为上箭头出托盘图标').toBeVisible()
            if (scene === 'feed') {
              await expect(root.locator('.x-app-nav .channel-mark[data-channel="x"]')).toBeVisible()
              await expect(root.locator('.x-upgrade')).toHaveText('升级')
              await expect(root.locator('.x-feed-channels .preview-action-text')).toHaveText(['为你推荐', '正在关注'])
              await expect(root.locator('[data-preview-action="x-feed-为你推荐"] svg.lucide-chevron-down')).toBeVisible()
              await expect(root.locator('[data-preview-action="x-feed-grok"]')).toBeVisible()
              const composeBackground = await xScene.locator('.x-compose-fab').evaluate((node: HTMLElement) => getComputedStyle(node).backgroundColor)
              expect(composeBackground, 'X 发帖按钮应有蓝色实心背景').toBe('rgb(29, 155, 240)')
              const channelBoxes = await root.locator('.x-feed-channels > button').evaluateAll((nodes) => nodes.map((node) => {
                const rect = node.getBoundingClientRect()
                const screen = (node.closest('.device-screen') as HTMLElement).getBoundingClientRect()
                return { center: rect.left + rect.width / 2 - screen.left, screenWidth: screen.width }
              }))
              expect(channelBoxes).toHaveLength(2)
              channelBoxes.forEach((box, index) => {
                expectNativeMetric(box.center, box.screenWidth, [90.5, 240.5][index], `X 顶部第 ${index + 1} 个频道中心：${JSON.stringify(box)}`)
              })
              const authorIconBoxes = await root.locator('.x-author-grok, .x-author-more').evaluateAll((nodes) => nodes.map((node) => {
                const rect = node.getBoundingClientRect()
                const screen = (node.closest('.device-screen') as HTMLElement).getBoundingClientRect()
                return { center: rect.left + rect.width / 2 - screen.left, screenWidth: screen.width }
              }))
              expect(authorIconBoxes).toHaveLength(2)
              ;[309, 338].forEach((center, index) => {
                expectNativeMetric(authorIconBoxes[index].center, authorIconBoxes[index].screenWidth, center, `X 作者行右侧第 ${index + 1} 个图标中心`)
              })
              const actionBoxes = await root.locator('.social-actions .preview-action-button').evaluateAll((nodes) => nodes.map((node) => {
                const rect = node.getBoundingClientRect()
                const screen = (node.closest('.device-screen') as HTMLElement).getBoundingClientRect()
                return { center: rect.left + rect.width / 2 - screen.left, screenWidth: screen.width }
              }))
              expect(actionBoxes).toHaveLength(6)
              ;[71, 128.67, 186.33, 244, 302.67, 340.33].forEach((center, index) => {
                expectNativeMetric(actionBoxes[index].center, actionBoxes[index].screenWidth, center, `X 信息流操作第 ${index + 1} 项中心`)
              })
            }
          }
          if (line === 'weibo') {
            await expect(root.locator('.weibo-super-topic')).toHaveCount(scene === 'feed' ? 1 : 0)
            await expect(root.locator('[data-preview-action="weibo-feed-compose"]')).toHaveCount(scene === 'feed' ? 1 : 0)
            if (scene === 'feed') {
              await expect(root.locator('.weibo-feed-channels .preview-action-text')).toHaveText(['推荐', '关注'])
              await expect(root.locator('.timeline-reply-entry'), '微博信息流不应出现评论输入坞').toHaveCount(0)
            }
          }
          if (line === 'x' && scene === 'feed') {
            const tabs = page.locator('#desk-preview .x-main-tabs button:visible')
            await expect(tabs).toHaveCount(5)
            await expect(page.locator('#desk-preview .x-main-tabs [aria-label="Grok"] svg:visible')).toBeVisible()
            await expect(page.locator(`#desk-preview .x-main-tabs [aria-label="${copyZh.platformPreview.xHome}"] [data-preview-icon="x-home"]`), 'X 底栏首页应为实心房屋').toBeVisible()
            await expect(page.locator(`#desk-preview .x-main-tabs [aria-label="${copyZh.platformPreview.xMessages}"] svg.lucide-message-circle`), 'X 底栏私信应为圆气泡而不是信封').toBeVisible()
            const xTabColors = await tabs.evaluateAll((nodes) => nodes.map((node) => getComputedStyle(node).color))
            expect(xTabColors.every((color) => color === 'rgb(231, 233, 234)'), `X 底栏图标应统一为亮色：${JSON.stringify(xTabColors)}`).toBe(true)
          }
          if (line === 'bluesky' || line === 'mastodon') {
            await expect(root.locator('.preview-author-handle').first()).toHaveText('@onebis')
          }
          if ((line === 'bluesky' || line === 'mastodon') && scene === 'detail') {
            await expect(root.locator('.social-detail-author')).toBeVisible()
            const authorBox = await root.locator('.social-detail-author').boundingBox()
            const bodyBox = await root.locator('.preview-post-content').boundingBox()
            expect(authorBox && bodyBox, '详情作者区和正文应有几何区域').toBeTruthy()
            expect(bodyBox!.y, '详情正文应位于独立作者头部之后').toBeGreaterThan(authorBox!.y + authorBox!.height)
            if (line === 'bluesky') {
              const authorLayout = await root.locator('.social-detail-author .preview-author').evaluate((node: HTMLElement) => {
                const avatar = node.querySelector('.preview-avatar') as HTMLElement
                const name = node.querySelector('.preview-author-name') as HTMLElement
                const avatarRect = avatar.getBoundingClientRect()
                const nameRect = name.getBoundingClientRect()
                return { flexDirection: getComputedStyle(node).flexDirection, avatarBottom: avatarRect.bottom, nameTop: nameRect.top, avatarRight: avatarRect.right, nameLeft: nameRect.left }
              })
              expect(authorLayout.flexDirection).toBe('row')
              expect(authorLayout.nameTop, `Bluesky 昵称应位于头像右侧：${JSON.stringify(authorLayout)}`).toBeLessThan(authorLayout.avatarBottom)
              expect(authorLayout.nameLeft).toBeGreaterThan(authorLayout.avatarRight)
            }
            const widths = await root.evaluate((node: HTMLElement) => {
              const body = node.querySelector('.preview-post-content') as HTMLElement
              const style = getComputedStyle(node)
              return {
                root: node.getBoundingClientRect().width,
                scroller: (node.closest('.device-screen-content') as HTMLElement).clientWidth,
                body: body.getBoundingClientRect().width,
                columns: style.gridTemplateColumns,
                areas: style.gridTemplateAreas,
                bodyArea: getComputedStyle(body).gridArea,
              }
            })
            expect(widths.body, `详情正文应占满内容区：${JSON.stringify(widths)}`).toBeGreaterThanOrEqual(widths.root - 36)
          }
          if (line === 'bluesky' && scene === 'detail') {
            const follow = root.locator('.bluesky-follow')
            await expect(follow).toBeVisible()
            await follow.click()
            await expect(follow).toHaveAttribute('aria-pressed', 'true')
            await follow.click()
            await expect(follow).toHaveAttribute('aria-pressed', 'false')
          }
          if (line === 'mastodon') {
            const textStyle = await root.locator('.preview-post-content .outbox-preview-text').evaluate((node: HTMLElement) => {
              const style = getComputedStyle(node)
              return {
                fontSize: Number.parseFloat(style.fontSize),
                lineHeight: Number.parseFloat(style.lineHeight),
                screenWidth: (node.closest('.device-screen') as HTMLElement).getBoundingClientRect().width,
              }
            })
            expectNativeMetric(textStyle.fontSize, textStyle.screenWidth, scene === 'detail' ? 18 : 16, `Mastodon ${scene} 正文字号`)
            if (scene === 'detail') expectNativeMetric(textStyle.lineHeight, textStyle.screenWidth, 26.28, 'Mastodon 详情正文行高')
            await expect(root.locator('.bluesky-follow')).toHaveCount(0)
            if (scene === 'detail') {
              await expect(root.locator('.timeline-detail-meta')).toHaveCount(0)
              await expect(root.locator('.social-detail-author time')).toHaveText('11月20日')
              await expect(root.locator('[data-preview-action="mastodon-author-more"]')).toBeVisible()
              await expect(root.locator('[data-preview-action="mastodon-detail-share"]')).toBeVisible()
              const nav = root.locator('.social-native-nav')
              await expect(nav.locator('.social-back')).toHaveAttribute('aria-label', copyZh.platformPreview.tabHome)
              await expect(nav.locator('.social-back .preview-action-text')).toHaveText(copyZh.platformPreview.tabHome)
              await expect(nav.locator('strong')).toHaveText(copyZh.platformPreview.mastodonPostFrom('预览测试账号'))
              const authorBox = await root.locator('.social-detail-author').boundingBox()
              const bodyBox = await root.locator('.preview-post-content').boundingBox()
              const nameBox = await root.locator('.social-detail-author .preview-author-name').boundingBox()
              const timeBox = await root.locator('.social-detail-author time').boundingBox()
              expect(authorBox && bodyBox && nameBox && timeBox, 'Mastodon 作者、时间和正文应有几何区域').toBeTruthy()
              expect(timeBox!.y, 'Mastodon 时间应位于作者名下一行').toBeGreaterThanOrEqual(nameBox!.y + nameBox!.height - 1)
              const moreBox = await root.locator('[data-preview-action="mastodon-author-more"]').boundingBox()
              expect(moreBox && nameBox, 'Mastodon 作者更多按钮和名称应有几何区域').toBeTruthy()
              expect(moreBox!.y, 'Mastodon 更多按钮应与作者名称行垂直相交').toBeLessThan(nameBox!.y + nameBox!.height)
              expect(moreBox!.y + moreBox!.height, 'Mastodon 更多按钮不应位于名称行下方').toBeGreaterThan(nameBox!.y)
              expect(moreBox!.x, 'Mastodon 更多按钮应位于作者名称之后').toBeGreaterThan(nameBox!.x + nameBox!.width)
              expect(bodyBox!.y, 'Mastodon 正文应位于作者和时间之后').toBeGreaterThan(authorBox!.y + authorBox!.height)
            }
          }
          if (line === 'jike' && savedFields.has('segments')) {
            const images = root.locator('.preview-segments .post-image-grid img')
            await expect(images).toHaveCount(2)
            const positions = await images.evaluateAll((nodes) => nodes.map((node) => {
              const rect = node.getBoundingClientRect()
              return { x: rect.x, y: rect.y }
            }))
            expect(positions[1].y, '即刻连续图片应并排显示').toBeLessThanOrEqual(positions[0].y + 2)
            expect(positions[1].x).toBeGreaterThan(positions[0].x + 2)
            const sizes = await images.evaluateAll((nodes) => nodes.map((node) => {
              const rect = node.getBoundingClientRect()
              const screen = (node.closest('.device-screen') as HTMLElement).getBoundingClientRect()
              return { width: rect.width, height: rect.height, screenWidth: screen.width }
            }))
            sizes.forEach((size) => {
              const widthDp = size.width * 360 / size.screenWidth
              const heightDp = size.height * 360 / size.screenWidth
              expect(widthDp, '即刻图片应使用紧凑方形缩略图').toBeLessThanOrEqual(100)
              expect(Math.abs(widthDp - heightDp), '即刻缩略图应为正方形').toBeLessThanOrEqual(1)
            })
            if (scene === 'detail') {
              const firstImage = root.locator('.preview-segments .post-image-grid button').first()
              await firstImage.click()
              // 预览区是成稿效果，点图只切换当前图，不打开编辑器的放大层。
              await expect(page.locator('.lightbox')).toHaveCount(0)
            }
          }
          if (line === 'weibo') {
            await expect(root.locator('[data-preview-action="weibo-赞"].social-action [data-preview-icon="weibo-like"]')).toBeVisible()
            if (scene === 'detail') {
              const geometry = await root.evaluate((node: HTMLElement) => {
                const body = node.querySelector('.preview-post-content') as HTMLElement
                const avatar = node.querySelector('.preview-avatar') as HTMLElement
                return {
                  bodyLeft: body.getBoundingClientRect().left,
                  avatarLeft: avatar.getBoundingClientRect().left,
                }
              })
              expect(geometry.bodyLeft, '微博详情正文应从头像左缘开始，占满内容宽度').toBeLessThanOrEqual(geometry.avatarLeft + 1)
              await expect(root.locator('.weibo-detail-dock .timeline-reply-entry')).toHaveCount(0)
              await expect(root.locator('.weibo-detail-dock .social-action')).toHaveCount(3)
              const weiboDockColor = await root.locator('.weibo-detail-dock .social-action svg').first().evaluate((node: SVGElement) => getComputedStyle(node).color)
              expect(weiboDockColor, '微博详情底栏图标应为真机深灰 #333').toBe('rgb(51, 51, 51)')
              await expect(root.locator('.weibo-listen')).toBeVisible()
              const follow = root.locator('.weibo-detail-follow')
              await expect(follow).toHaveAttribute('aria-pressed', 'false')
              await follow.click()
              await expect(follow).toHaveAttribute('aria-pressed', 'true')
              await follow.click()
              await expect(follow).toHaveAttribute('aria-pressed', 'false')
              const dockActions = await root.locator('.weibo-detail-dock .social-actions, .weibo-detail-dock .social-action').evaluateAll((nodes) => {
                const screen = (nodes[0].closest('.device-screen') as HTMLElement).getBoundingClientRect()
                return nodes.map((node) => {
                  const rect = node.getBoundingClientRect()
                  return { left: rect.left - screen.left, center: rect.left + rect.width / 2 - screen.left, width: rect.width, screenWidth: screen.width }
                })
              })
              expectNativeMetric(dockActions[0].left, dockActions[0].screenWidth, 84.67, '微博详情操作区左缘')
              expectNativeMetric(dockActions[0].width, dockActions[0].screenWidth, 275.33, '微博详情操作区宽度')
              const nativeCenters = [130.67, 222.33, 314]
              nativeCenters.forEach((center, index) => {
                expectNativeMetric(dockActions[index + 1].center, dockActions[index + 1].screenWidth, center, `微博详情第 ${index + 1} 个操作中心`)
              })
            }
          }
          if (line === 'x') {
            await expect(root.locator('.preview-author-handle').first()).toHaveText('@onebis')
            await expect(root.locator('.x-detail-follow')).toHaveCount(scene === 'detail' ? 1 : 0)
            const authorMore = root.locator('.x-author-more')
            await expect(authorMore).toBeVisible()
            if (scene === 'detail') {
              const moreBox = await authorMore.boundingBox()
              const followBox = await root.locator('.x-detail-follow').boundingBox()
              expect(moreBox && followBox, 'X 详情的关注和更多应有几何区域').toBeTruthy()
              expect(moreBox!.x, 'X 更多按钮应位于关注按钮之后且不重叠').toBeGreaterThanOrEqual(followBox!.x + followBox!.width - 1)
              await expect(root.locator('.social-native-nav strong')).toHaveText('发帖')
              await expect(root.locator('.x-grok-explain')).toBeVisible()
              await expect(root.locator('.timeline-reply-entry .preview-comment-entry')).toBeVisible()
              await expect(root.locator('.timeline-reply-entry .preview-comment-entry'), 'X 详情回复占位应为发布你的回复').toHaveText(copyZh.platformPreview.xReplyPlaceholder)
              const xReplyStyles = await root.locator('.timeline-reply-entry').evaluate((node: HTMLElement) => ({
                placeholder: getComputedStyle(node.querySelector('.preview-comment-entry') as HTMLElement).color,
                tools: [...node.querySelectorAll('.platform-x-reply-tools .preview-action-button')].map((button) => getComputedStyle(button).color),
              }))
              expect(xReplyStyles.placeholder, 'X 回复占位应为弱化灰').toBe('rgb(113, 118, 123)')
              expect(xReplyStyles.tools.every((color) => color === 'rgb(113, 118, 123)'), `X 回复工具图标应为灰色：${JSON.stringify(xReplyStyles.tools)}`).toBe(true)
              const follow = root.locator('.x-detail-follow')
              const bodyBox = await root.locator('.preview-post-content').boundingBox()
              expect(followBox && bodyBox, 'X 详情应有作者关注和正文区域').toBeTruthy()
              expect(followBox!.y + followBox!.height, 'X 关注按钮不应覆盖正文').toBeLessThanOrEqual(bodyBox!.y + 1)
              await follow.click()
              await expect(follow).toHaveAttribute('aria-pressed', 'true')
              await follow.click()
              await expect(follow).toHaveAttribute('aria-pressed', 'false')
              const geometry = await root.evaluate((node: HTMLElement) => {
                const rect = (selector: string) => {
                  const element = node.querySelector(selector)
                  return element ? element.getBoundingClientRect() : null
                }
                return {
                  avatar: rect(':scope > .preview-author .preview-avatar')?.left,
                  body: rect('.preview-post-content')?.left,
                  meta: rect('.timeline-detail-meta')?.left,
                  actions: rect('.social-actions')?.left,
                  sort: rect('.x-reply-sort')?.left,
                  reply: rect(':scope > .timeline-reply-entry')?.left,
                }
              })
              expect(geometry.avatar, 'X 详情应有作者头像').toBeDefined()
              for (const [key, left] of Object.entries(geometry)) {
                if (key === 'avatar') continue
                expect(left, `X 详情应有 ${key} 区域：${JSON.stringify(geometry)}`).toBeDefined()
                expect(Math.abs(left! - geometry.avatar!), `X 详情的 ${key} 应与头像左缘对齐：${JSON.stringify(geometry)}`).toBeLessThanOrEqual(2)
              }
            }
            const tabs = sceneContainer(page, line, scene).locator('.x-main-tabs')
            await expect(tabs).toBeVisible()
            await expect(tabs.getByRole('button')).toHaveCount(5)
            const tabBoxes = await tabs.locator('.preview-action-button').evaluateAll((nodes) => {
              const screen = (nodes[0].closest('.device-screen') as HTMLElement).getBoundingClientRect()
              return nodes.map((node) => {
                const rect = node.getBoundingClientRect()
                return { center: rect.left + rect.width / 2 - screen.left, screenWidth: screen.width }
              })
            })
            const nativeCenters = [32.67, 106, 179.67, 253, 327]
            expect(tabBoxes).toHaveLength(nativeCenters.length)
            nativeCenters.forEach((center, index) => {
              expectNativeMetric(tabBoxes[index].center, tabBoxes[index].screenWidth, center, `X 底部导航第 ${index + 1} 项中心`)
            })
            await expectMainTabsAtBottom(line, scene, root)
          }
          if (line === 'weibo') {
            if (scene === 'feed') {
              await expect(root.locator('.weibo-listen')).toHaveCount(0)
              await expect(root.locator('.weibo-detail-follow')).toHaveCount(0)
              const feedFollow = root.locator('.weibo-feed-follow')
              await expect(feedFollow).toBeVisible()
              await expect(feedFollow).toHaveText('+关注')
              await expect(root.locator('.weibo-feed-more')).toBeVisible()
              const tabs = sceneContainer(page, line, scene).locator('.weibo-main-tabs')
              await expect(tabs.getByRole('button')).toHaveCount(5)
              await expect(tabs.locator('.preview-action-text')).toHaveText(['首页', '视频', '发现', '消息', '我'])
              const tabBoxes = await tabs.getByRole('button').evaluateAll((nodes) => nodes.map((node) => {
                const rect = node.getBoundingClientRect()
                const screen = (node.closest('.device-screen') as HTMLElement).getBoundingClientRect()
                return { left: rect.left - screen.left, width: rect.width, screenWidth: screen.width }
              }))
              tabBoxes.forEach((box, index) => {
                expectNativeMetric(box.left, box.screenWidth, index * 72, `微博底部导航第 ${index + 1} 项左缘`)
                expectNativeMetric(box.width, box.screenWidth, 72, `微博底部导航第 ${index + 1} 项宽度`)
              })
              await expectMainTabsAtBottom(line, scene, root)
            }
          }
          if (line === 'threads') {
            const track = root.locator('.image-carousel-track')
            if (await track.count()) await expect.poll(() => track.evaluate((element: HTMLElement) => element.scrollLeft)).toBe(0)
          }
        }
        if (line === 'wechat-pic' && scene === 'feed') {
          await expect(root.locator('.wechat-pic-actions')).toHaveCount(0)
          const feedScene = sceneContainer(root.page(), line, scene)
          await expect(feedScene.locator('.wechat-pic-feed-nav strong')).toHaveText('服务号')
          const feedBack = feedScene.locator('[data-preview-action="wxp-feed-back"]')
          await expect(feedBack).toBeVisible()
          await feedBack.click()
          await expect(root).toBeVisible()
          await expect(feedScene.locator('.wechat-pic-feed-tabs')).toBeVisible()
          const notice = feedScene.locator('[data-preview-action="wxp-feed-notifications"]')
          await expect(notice).toBeVisible()
          await expect(notice.locator('svg')).toBeVisible()
          const noticeBorder = await notice.evaluate((node: HTMLElement) => getComputedStyle(node).borderBottomWidth)
          expect(noticeBorder, '微信贴图通知行应有分隔线').toBe('1px')
          const feedNav = feedScene.locator('.wechat-pic-feed-tabs')
          await expect(feedNav.locator('strong')).toHaveText('贴图')
          const activeFeedTab = feedNav.locator('[data-active="true"]')
          await expect(activeFeedTab).toHaveText('推荐')
          const underline = await activeFeedTab.evaluate((node: HTMLElement) => {
            const style = getComputedStyle(node, '::after')
            return { content: style.content, height: style.height, background: style.backgroundColor }
          })
          expect(underline.content).not.toBe('none')
          expect(Number.parseFloat(underline.height)).toBeGreaterThan(0)
          expect(underline.background).not.toBe('rgba(0, 0, 0, 0)')
          const coverRatio = await root.locator('.platform-feed-cover').first().evaluate((node: HTMLElement) => node.getBoundingClientRect().height / node.getBoundingClientRect().width)
          expect(coverRatio, '微信贴图双列封面应使用竖向展示比例').toBeCloseTo(4 / 3, 1)
          const cards = page.locator('#desk-preview .note-feed-card:visible')
          await expect(cards).toHaveCount(2)
          const positions = await cards.evaluateAll((nodes) => nodes.map((node) => {
            const rect = node.getBoundingClientRect()
            return { left: rect.left, top: rect.top, width: rect.width }
          }))
          expect(positions).toHaveLength(2)
          expect(Math.abs(positions[0].top - positions[1].top)).toBeLessThanOrEqual(2)
          expect(positions[1].left).toBeGreaterThan(positions[0].left + positions[0].width / 2)
        }

        if (line === 'zhihu' && scene === 'detail') {
          await expect(root.locator('.zhihu-detail-actions .preview-action-button')).toHaveCount(5)
          await expect(root.locator('[data-preview-action="article-answer-赞同"] [data-preview-icon="zhihu-agree"]')).toBeVisible()
          await expect(root.locator('[data-preview-action="article-answer-反对"] [data-preview-icon="zhihu-oppose"]'), '知乎反对应为向下三角').toBeVisible()
          await expect(root.locator('[data-preview-action="article-answer-收藏"] [data-preview-icon="zhihu-star"]')).toBeVisible()
          await expect(root.locator('[data-preview-action="article-answer-评论"] [data-preview-icon="zhihu-comment"]')).toBeVisible()
          await expect(root.locator('[data-preview-action="article-answer-反对"] svg.lucide-thumbs-down')).toHaveCount(0)
          await expect(root.locator('[data-preview-action="zhihu-more"] [data-preview-icon="zhihu-more"]'), '知乎底栏更多应为竖点').toBeVisible()
          await expect(root.locator('[data-preview-action="zhihu-share"] [data-preview-icon="curved-share"]'), '知乎分享应为回弯箭头').toBeVisible()
          await expect(root.locator('.zhihu-author-row .preview-follow-button'), '知乎关注应为 + 关注').toHaveText('+ 关注')
          await expect(root.locator('.zhihu-author-row .preview-author-name')).toHaveText('预览测试账号')
          await expect(root.locator('.zhihu-author-row .zhihu-author-bio'), '知乎作者行应展示作者简介').toHaveText('专注产品与工程实践的作者')
          const dockComment = root.locator('.zhihu-detail-actions > .preview-comment-entry')
          await expect(dockComment, '知乎底栏左侧应为评论输入胶囊').toBeVisible()
          await expect(dockComment).toHaveText(copyZh.platformPreview.zhihuJoinDiscussion)
          await expect(root.locator('.zhihu-dock-author')).toHaveCount(0)
          const oppose = root.locator('[data-preview-action="article-answer-反对"]')
          await oppose.click()
          await expect(oppose).toHaveAttribute('aria-pressed', 'true')
          await expect(oppose).toHaveAttribute('data-active', 'true')
          await oppose.click()
          await expect(oppose).toHaveAttribute('aria-pressed', 'false')
          const zhihuDockBox = await root.evaluate((node: HTMLElement) => {
            const screen = node.closest('.device-screen') as HTMLElement
            const input = node.querySelector('.zhihu-detail-actions > .preview-comment-entry') as HTMLElement
            const inputStyle = getComputedStyle(input)
            const inputRect = input.getBoundingClientRect()
            const screenRect = screen.getBoundingClientRect()
            const icons = [...node.querySelectorAll('.zhihu-detail-actions [data-preview-icon]')].map((icon) => {
              const rect = icon.getBoundingClientRect()
              return { name: icon.getAttribute('data-preview-icon'), size: rect.width }
            })
            return {
              screenWidth: screenRect.width,
              inputLeft: inputRect.left - screenRect.left,
              inputWidth: inputRect.width,
              inputHeight: inputRect.height,
              inputRadius: inputStyle.borderRadius,
              inputBackground: inputStyle.backgroundColor,
              icons,
            }
          })
          expectNativeMetric(zhihuDockBox.inputLeft, zhihuDockBox.screenWidth, 16, '知乎底栏输入胶囊左缘')
          expectNativeMetric(zhihuDockBox.inputWidth, zhihuDockBox.screenWidth, 110.3, '知乎底栏输入胶囊宽度')
          expectNativeMetric(zhihuDockBox.inputHeight, zhihuDockBox.screenWidth, 36, '知乎底栏输入胶囊高度')
          expect(zhihuDockBox.inputBackground, '知乎底栏输入胶囊浅底').toBe('rgb(248, 248, 250)')
          const expectedIconSizes: Record<string, number> = { 'zhihu-agree': 26, 'zhihu-oppose': 28, 'zhihu-star': 26, 'zhihu-comment': 26, 'zhihu-more': 26 }
          for (const icon of zhihuDockBox.icons) {
            expect(icon.size * 360 / zhihuDockBox.screenWidth, `知乎底栏 ${icon.name} 图标尺寸`).toBeCloseTo(expectedIconSizes[icon.name!] ?? 0, 0)
          }
          const agreeBox = await root.locator('[data-preview-action="article-answer-赞同"]').boundingBox()
          const inputBox = await dockComment.boundingBox()
          expect(inputBox!.x + inputBox!.width, '评论输入胶囊不能伸入右侧操作组').toBeLessThanOrEqual(agreeBox!.x + 1)
          const actionCenters = await root.locator('.zhihu-detail-actions .preview-actions-answer > .preview-action-button, .zhihu-detail-actions > .preview-action-button').evaluateAll((nodes) => {
            const screen = (nodes[0].closest('.device-screen') as HTMLElement).getBoundingClientRect()
            return nodes.map((node) => {
              const rect = node.getBoundingClientRect()
              return { label: node.getAttribute('aria-label'), center: rect.left + rect.width / 2 - screen.left, width: rect.width, screenWidth: screen.width }
            })
          })
          const nativeCenters = [162.17, 206.67, 251.17, 295.17, 333.5]
          actionCenters.forEach((box, index) => {
            expectNativeMetric(box.center, box.screenWidth, nativeCenters[index], `知乎详情第 ${index + 1} 个操作中心：${JSON.stringify(actionCenters)}`)
          })
        }

        if (line === 'zhihu' && scene === 'detail') {
          const zhihuTypography = await root.evaluate((element) => {
            const read = (node: Element | null) => {
              if (!node) return null
              const style = getComputedStyle(node)
              return {
                fontSize: Number.parseFloat(style.fontSize),
                lineHeight: Number.parseFloat(style.lineHeight),
                fontWeight: Number(style.fontWeight),
                marginTop: Number.parseFloat(style.marginTop),
                marginBottom: Number.parseFloat(style.marginBottom),
                color: style.color,
              }
            }
            const body = element.querySelector('.outbox-block-body')
            return {
              title: read(element.querySelector('.platform-title')),
              body: read(body),
              p: read(body?.querySelector(':scope > p') ?? null),
              h3: read(body?.querySelector('h3') ?? null),
            }
          })
          const expectClose = (actual: number | undefined, target: number, label: string) => {
            expect(actual, `知乎详情 ${label}`).toBeDefined()
            expect(Math.abs((actual ?? 0) - target), `知乎详情 ${label}：实际 ${actual}，目标 ${target}`).toBeLessThanOrEqual(0.5)
          }
          // 真机基准：360dp 屏宽，预览 390px，1dp = 390/360 = 1.0833px。
          const dp = 390 / 360
          expectClose(zhihuTypography.title?.fontSize, 22 * dp, '标题字号（22dp）')
          expectClose(zhihuTypography.title?.lineHeight, 30 * dp, '标题行高（30dp）')
          expectClose(zhihuTypography.title?.fontWeight, 600, '标题字重')
          expectClose(zhihuTypography.body?.fontSize, 17 * dp, '正文字号（17dp）')
          expectClose(zhihuTypography.body?.lineHeight, 26 * dp, '正文行高（26dp）')
          expectClose(zhihuTypography.p?.marginTop, 1.4 * 17 * dp, '段落上间距（1.4em）')
          expectClose(zhihuTypography.p?.marginBottom, 1.4 * 17 * dp, '段落下间距（1.4em）')
          expectClose(zhihuTypography.h3?.fontSize, 1.1 * 17 * dp, '三级标题字号（1.1em）')
          expectClose(zhihuTypography.h3?.lineHeight, 1.5 * 1.1 * 17 * dp, '三级标题行高（1.5）')
          expectClose(zhihuTypography.h3?.marginTop, 0, '首个子标题上间距')
          expectClose(zhihuTypography.h3?.marginBottom, 1.27273 * 1.1 * 17 * dp, '三级标题下间距（1.27273em）')
          expect(zhihuTypography.h3?.fontWeight, '知乎详情 三级标题字重').toBe(600)
        }

        if (scene === 'detail' && ['zhihu', 'sspai', 'v2ex', 'juejin', 'appinn'].includes(line)) {
          const codeBlock = root.locator('.code-block').first()
          await expect(codeBlock).toBeVisible()
          await expect(codeBlock.locator('button[data-code-action="copy"]')).toBeVisible()
          await codeBlock.locator('button[data-code-action="copy"]').click()
          expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('const parity = true')
          const expand = codeBlock.locator('button[data-code-action="expand"]')
          if (await expand.count()) {
            await expand.click()
            await expect(expand).toHaveAttribute('aria-expanded', 'true')
            await expect(codeBlock).toHaveClass(/is-expanded/)
            await expand.click()
            await expect(expand).toHaveAttribute('aria-expanded', 'false')
          }
        }

        await waitForSceneMedia(root)
        await expectSceneStructure(line, scene, root, savedFields)
        const previewScroller = page.locator('#desk-preview .device-screen-content:visible, #desk-preview .device-browser .device-screen:visible').first()
        await previewScroller.evaluate((node: HTMLElement) => { node.scrollTop = 0 })
        await expect.poll(() => previewScroller.evaluate((node: HTMLElement) => node.scrollTop)).toBe(0)
        await expectReadableGeometry(page, line, scene, root)
        if (line === 'xiaohongshu' && scene === 'feed') {
          await expect(page.locator('#desk-preview .note-feed-card:visible')).toHaveCount(1)
          const clearance = await page.locator('.note-feed-tabs').evaluate((nav) => {
            const rect = (selector: string) => nav.querySelector(selector)?.getBoundingClientRect()
            const menu = rect('.note-feed-menu')
            const channels = rect('.note-feed-channels')
            const search = rect('.note-feed-search')
            return { menuRight: menu?.right ?? 0, channelsLeft: channels?.left ?? 0, channelsRight: channels?.right ?? 0, searchLeft: search?.left ?? 0 }
          })
          expect(clearance.menuRight).toBeLessThanOrEqual(clearance.channelsLeft + 1)
          expect(clearance.searchLeft).toBeGreaterThanOrEqual(clearance.channelsRight - 1)
          const dock = await page.locator('.xhs-main-tabs').evaluate((tabs) => {
            const box = tabs.getBoundingClientRect()
            const screen = tabs.closest('.device-screen')?.getBoundingClientRect()
            return { bottom: box.bottom, screenBottom: screen?.bottom ?? 0 }
          })
          expect(Math.abs(dock.bottom - dock.screenBottom)).toBeLessThanOrEqual(24)
        }
        if (['sspai', 'v2ex', 'juejin', 'appinn'].includes(line)) {
          const toolbar = await page.locator('.device-browser-bar').evaluate((bar) => {
            const box = bar.getBoundingClientRect()
            const switching = bar.querySelector<HTMLElement>('.device-switch')?.getBoundingClientRect()
            return { height: box.height, switchTop: switching?.top ?? 0, switchBottom: switching?.bottom ?? 0, barTop: box.top, barBottom: box.bottom }
          })
          expect(toolbar.height).toBeLessThanOrEqual(52)
          expect(toolbar.switchTop).toBeGreaterThanOrEqual(toolbar.barTop)
          expect(toolbar.switchBottom).toBeLessThanOrEqual(toolbar.barBottom)
          const collision = await page.locator('.device-browser-bar').evaluate((bar) => {
            const group = (selector: string) => {
              const node = bar.querySelector<HTMLElement>(selector)
              if (!node || getComputedStyle(node).display === 'none') return null
              const rect = node.getBoundingClientRect()
              return { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }
            }
            const toggleNode = bar.querySelector<HTMLElement>('.preview-wide-toggle')
            const toggleRect = toggleNode?.getBoundingClientRect()
            return {
              address: group('.device-address'),
              scenes: group('.device-switch'),
              toggle: toggleRect ? { left: toggleRect.left, right: toggleRect.right, top: toggleRect.top, bottom: toggleRect.bottom } : null,
            }
          })
          if (collision.address) expect(collision.address.right).toBeLessThanOrEqual(collision.scenes!.left + 1)
          if (collision.toggle) {
            expect(collision.toggle.left).toBeGreaterThanOrEqual(collision.scenes!.left - 1)
            expect(collision.toggle.right).toBeLessThanOrEqual(collision.scenes!.right + 1)
            expect(collision.toggle.top).toBeGreaterThanOrEqual(collision.scenes!.top - 1)
            expect(collision.toggle.bottom).toBeLessThanOrEqual(collision.scenes!.bottom + 1)
          }
        } else {
          const deviceGeometry = await page.locator('.device-phone:visible').first().evaluate((phone) => {
            const switching = phone.querySelector<HTMLElement>('.device-switch')
            const content = phone.querySelector<HTMLElement>('.device-screen-content')
            if (!switching || !content) return null
            const bar = switching.getBoundingClientRect()
            const body = content.getBoundingClientRect()
            return { top: bar.top, bottom: bar.bottom, bodyTop: body.top, width: bar.width, bodyWidth: body.width, height: bar.height }
          })
          expect(deviceGeometry, `${line}/${scene} 应有通栏贴顶的场景筛选区`).not.toBeNull()
          expect(Math.abs(deviceGeometry!.bottom - deviceGeometry!.bodyTop)).toBeLessThanOrEqual(1)
          expect(Math.abs(deviceGeometry!.width - deviceGeometry!.bodyWidth)).toBeLessThanOrEqual(1)
          expect(deviceGeometry!.height).toBeGreaterThan(28)
          expect(Math.abs(deviceGeometry!.height / deviceGeometry!.width - 66 / 402)).toBeLessThanOrEqual(0.006)
        }
      } catch (error) {
        failure = error
      }

      try {
        await settleLayout(page)
        const scale = await readPhoneScale(page, line)
        if (scale) scaleBaselines.set(scene, scale)
        evidence.geometry = await collectGeometry(page, line, scene)
        if (CAPTURE_SCREENSHOTS) {
          await expect(page.locator('.studio-toast-viewport')).toBeEmpty()
          await expect(page.locator('.preview-toast')).toHaveCount(0, { timeout: 5000 })
          // 联动外框属于编辑态，不属于读者端画面；截图前只移除这项编辑覆盖层。
          await page.evaluate(() => {
            document.querySelectorAll('.pane-preview .scope-frame-host').forEach((el) => el.classList.remove('scope-frame-host'))
            document.querySelectorAll('.pane-preview .preview-focus-layer').forEach((el) => el.replaceChildren())
            document.querySelectorAll('.pane-preview [data-focused-brick]').forEach((el) => el.removeAttribute('data-focused-brick'))
          })
          const platformDirectory = path.join(EVIDENCE_ROOT, line)
          mkdirSync(platformDirectory, { recursive: true })
          const screenshot = path.join(platformDirectory, `${scene}.png`)
          const phone = page.locator('.device-phone:visible').first()
          const browser = page.locator('.device-browser:visible').first()
          let target = page.locator('#desk-preview')
          if (await phone.count()) target = phone
          else if (await browser.count()) target = browser
          await target.screenshot({ path: screenshot, animations: 'disabled', timeout: 15_000 })
          evidence.screenshot = screenshot
        }
        if (line === 'threads' && scene === 'detail') {
          const currentRoot = sceneRoot(page, line, scene).first()
          if (await currentRoot.locator('.image-carousel-arrow.next').count()) {
            await currentRoot.getByRole('button', { name: '下一张图片', exact: true }).click()
            await expect(currentRoot.locator('.image-carousel-count')).toHaveText('2 / 2')
            await expect.poll(() => currentRoot.locator('.image-carousel-track').evaluate((element: HTMLElement) => element.scrollLeft)).toBeGreaterThan(0)
          }
        }
        const feedbackScope = page.locator('#desk-preview .device-screen:visible')
        // 固定到当前场景里的具体按钮节点：滚动或轻提示出现后 :visible 集合可能重排，按序号重查会点到别的操作。
        const feedbackHandles = await feedbackScope.locator('button[data-preview-feedback]:visible').elementHandles()
        evidence.feedbackActions = feedbackHandles.length
        const staticScenes = new Set([
          'wechat/share', 'sspai/feed',
          'juejin/feed', 'appinn/detail', 'appinn/feed',
        ])
        if (!staticScenes.has(`${line}/${scene}`)) {
          expect(feedbackHandles.length, `${line}/${scene} 应覆盖屏幕内的轻反馈操作`).toBeGreaterThan(0)
        }
        let previousNoticeId = 0
        for (const button of feedbackHandles) {
          const kind = await button.getAttribute('data-preview-feedback-kind') as keyof typeof FEEDBACK_COPY
          const expectedMessage = FEEDBACK_COPY[kind]
          expect(await button.getAttribute('data-preview-feedback'), `${line}/${scene} 轻反馈提示文案`).toBe(expectedMessage)
          const pressedBefore = await button.getAttribute('aria-pressed')
          await button.click()
          const toast = page.locator('.preview-toast')
          await expect.poll(async () => Number(await toast.getAttribute('data-notice-id') ?? 0)).toBeGreaterThan(previousNoticeId)
          await expect(toast).toContainText(expectedMessage)
          previousNoticeId = Number(await toast.getAttribute('data-notice-id'))
          const pressedAfter = await button.getAttribute('aria-pressed')
          expect(pressedAfter, `${line}/${scene} 的轻反馈按钮不应切换选中态`).toBe(pressedBefore)
          await expect(page.locator('.preview-composer-sheet, .preview-local-comments, .preview-composer-scrim')).toHaveCount(0)
          await expect(feedbackScope.locator('textarea, input[type="text"]')).toHaveCount(0)
        }
        await expect(page.locator('.preview-toast')).toHaveCount(0, { timeout: 5000 })
        const toggleHandles = await feedbackScope.locator('button[data-preview-toggle="true"][data-preview-kind]:visible').elementHandles()
        for (const button of toggleHandles) {
          const label = `${line}/${scene} ${await button.getAttribute('aria-label') ?? ''}`
          const restColor = await button.evaluate((node) => getComputedStyle(node).color)
          await button.click()
          expect(await button.getAttribute('class'), `${label} 点亮态`).toContain('is-active')
          expect(await button.getAttribute('aria-pressed'), `${label} 点亮态`).toBe('true')
          await expect.poll(() => button.evaluate((node) => getComputedStyle(node).color), { message: `${label} 点亮色应区别于基础文字色` }).not.toBe(restColor)
          await button.click()
          expect(await button.getAttribute('class'), `${label} 取消点亮态`).not.toContain('is-active')
          expect(await button.getAttribute('aria-pressed'), `${label} 取消点亮态`).toBe('false')
          await expect.poll(() => button.evaluate((node) => getComputedStyle(node).color), { message: `${label} 取消后应恢复基础文字色` }).toBe(restColor)
        }
      } catch (error) {
        failure ??= error
      }

      if (failure) {
        evidence.status = 'failed'
        evidence.error = errorText(failure)
        report.errors.push(`${scene}：${evidence.error}`)
      }
      writeEvidence()
    }

    if (line === 'wechat') {
      publishedAt = '2026-11-29T09:30:00+08:00'
      await page.reload({ waitUntil: 'domcontentloaded' })
      await settleLaunch(page)
      const recentMessages = await selectScene(page, line, 'messages')
      await expect(recentMessages.locator('.preview-time')).toHaveText('5 天前')
      const recentBody = await selectScene(page, line, 'body')
      await expect(recentBody.locator('.wechat-article-meta time')).toHaveText('2026-11-29')
      publishedAt = PUBLISHED_TIME
    }

    if (line === 'jike' || line === 'mastodon') {
      publishedAt = '2026-11-29T09:30:00+08:00'
      await page.reload({ waitUntil: 'domcontentloaded' })
      await settleLaunch(page)
      for (const scene of ['detail', 'feed'] as const) {
        const recent = await selectScene(page, line, scene)
        await expect(recent.locator('time').first()).toHaveText(line === 'jike' && scene === 'detail' ? copyZh.platformPreview.longCalendarDate(2026, 11, 29) : '5 天前')
      }
      publishedAt = PUBLISHED_TIME
    }

    if (line === 'douyin') {
      const fileInput = page.locator('input[type="file"][accept*="video/mp4"]')
      await fileInput.setInputFiles(LANDSCAPE_VIDEO_PATH)
      const landscapeEntry = sceneRoot(page, line, 'feed').locator('.film-fullscreen-entry')
      await expect(landscapeEntry).toBeVisible({ timeout: 30_000 })
      const landscapePosition = await landscapeEntry.evaluate((button: HTMLElement) => {
        const stage = button.parentElement as HTMLElement
        const video = stage.querySelector('video') as HTMLVideoElement
        const stageRect = stage.getBoundingClientRect()
        const buttonRect = button.getBoundingClientRect()
        const contentHeight = stage.clientWidth * video.videoHeight / video.videoWidth
        return {
          buttonTop: buttonRect.top - stageRect.top,
          videoBottom: (stage.clientHeight + contentHeight) / 2,
          videoWidth: video.videoWidth,
          videoHeight: video.videoHeight,
        }
      })
      expect(landscapePosition.videoWidth).toBe(320)
      expect(landscapePosition.videoHeight).toBe(180)
      expect(landscapePosition.buttonTop).toBeGreaterThanOrEqual(landscapePosition.videoBottom)
      await fileInput.setInputFiles(VIDEO_PATH)
      await expect.poll(() => sceneRoot(page, line, 'feed').locator('video').evaluate((video: HTMLVideoElement) => video.videoHeight), { timeout: 30_000 }).toBe(568)
      await expect(fileInput).toBeEnabled({ timeout: 30_000 })
      await expect(sceneRoot(page, line, 'feed').locator('.film-fullscreen-entry')).toHaveCount(0)
    }

    const webLines = new Set(['sspai', 'v2ex', 'juejin', 'appinn'])
    if (webLines.has(line)) {
      await page.setViewportSize({ width: 1716, height: 1000 })
      await page.getByRole('button', { name: '宽屏预览', exact: true }).click()
      await expect(page.locator('#desk-preview')).toHaveAttribute('data-wide', 'true')
      await expect.poll(() => page.locator('.pane-preview-wide .device-screen').evaluate((element) => element.clientWidth)).toBeGreaterThan(1100)
      for (const scene of profile.previewScenes) {
        await selectScene(page, line, scene)
        const root = sceneRoot(page, line, scene).first()
        if (line === 'appinn' && scene === 'feed') {
          await expect(root.locator('.platform-feed-cover')).toHaveAttribute('data-preview', '2')
        }
        await expectReadableGeometry(page, line, scene, root)
        const webGeometry = await readWebGeometry(root)
        evidenceByScene(report, scene).webGeometry = webGeometry
        const expected = WEB_GEOMETRY[line]?.[scene]
        expect(expected, `${line}/${scene} 缺少网页几何基准`).toBeDefined()
        if (expected) expectWebGeometry(webGeometry, expected, `${line}/${scene}`)
        if (CAPTURE_SCREENSHOTS) {
          const screenshot = path.join(EVIDENCE_ROOT, line, `${scene}-desktop.png`)
          await page.locator('.pane-preview-wide .device-browser').screenshot({ path: screenshot, animations: 'disabled', timeout: 15_000 })
          evidenceByScene(report, scene).desktopScreenshot = screenshot
        }
      }
      await page.getByRole('button', { name: '退出宽屏预览', exact: true }).click()
      await expect(page.locator('#desk-preview')).not.toHaveAttribute('data-wide', 'true')
      await page.getByRole('button', { name: '宽屏预览', exact: true }).click()
      await page.keyboard.press('Escape')
      await expect(page.locator('#desk-preview')).not.toHaveAttribute('data-wide', 'true')
      await page.getByRole('button', { name: '预览', exact: true }).click()
      await expect(page.getByRole('button', { name: '预览', exact: true })).toHaveAttribute('aria-expanded', 'false')
      await page.getByRole('button', { name: '预览', exact: true }).click()
      await expect(page.locator('#desk-preview')).not.toHaveAttribute('data-wide', 'true')

      // 窄右栏（非宽屏）屏幕宽 406px：按真实站点移动断点核对字号、行高与段距。
      for (const scene of profile.previewScenes) {
        await selectScene(page, line, scene)
        const root = sceneRoot(page, line, scene).first()
        const narrowGeometry = await readWebGeometry(root)
        evidenceByScene(report, scene).webNarrowGeometry = narrowGeometry
        const expected = WEB_NARROW_GEOMETRY[line]?.[scene]
        expect(expected, `${line}/${scene} 缺少窄栏网页几何基准`).toBeDefined()
        if (expected) expectWebGeometry(narrowGeometry, expected, `${line}/${scene} 窄栏`)
      }
      // 右栏窄到放不下整段域名时地址胶囊收起，工具栏不挤压重叠。
      await page.setViewportSize({ width: 1440, height: 1000 })
      const browserBar = page.locator('.device-browser-bar:visible').first()
      await expect(browserBar.locator('.device-address')).toBeHidden()
      expect(await browserBar.evaluate((element) => {
        const traffic = element.querySelector('.device-traffic')!.getBoundingClientRect()
        const sceneSwitch = element.querySelector('.device-switch')!.getBoundingClientRect()
        return element.scrollWidth <= element.clientWidth && traffic.right <= sceneSwitch.left
      }), `${line} 窄右栏工具栏溢出或重叠`).toBe(true)
      await page.setViewportSize({ width: 1716, height: 1000 })
      await expect(browserBar.locator('.device-address')).toBeVisible()
    }

    await page.setViewportSize({ width: 390, height: 844 })
    const mobilePreviewToggle = page.getByRole('button', { name: '预览', exact: true })
    if (await mobilePreviewToggle.getAttribute('aria-expanded') !== 'true') await mobilePreviewToggle.click()
    await expect(page.locator('#desk-preview')).toBeVisible()
    await page.evaluate(() => document.documentElement.style.removeProperty('--spacing-preview'))
    const longSegments = hasPublishField(line, 'segments')
      ? (await (await reliableGet(page, `${apiPath(line)}/${encodeURIComponent(draft.id)}`, { headers: { origin: e2eOrigin() } })).json() as { segments?: { type: string; text?: string }[] }).segments
        ?.map((segment) => segment.type === 'text' ? { ...segment, text: LONG_BODY } : segment)
      : undefined
    const longData: Record<string, unknown> = {
      body: hasPublishField(line, 'body') && !hasPublishField(line, 'segments') ? LONG_BODY : undefined,
      caption: hasPublishField(line, 'caption') ? LONG_BODY.slice(0, 500) : undefined,
      summary: hasPublishField(line, 'summary') ? LONG_BODY.slice(0, 240) : undefined,
      digest: hasPublishField(line, 'digest') ? LONG_BODY.slice(0, 120) : undefined,
      segments: longSegments,
      blocks: hasPublishField(line, 'blocks') ? [paragraph(line === 'zhihu' ? ZHIHU_LONG_BODY : LONG_BODY)] : undefined,
    }
    const longPatch = Object.fromEntries(Object.entries(longData).filter(([, value]) => value !== undefined))
    const longRevision = await currentRevision(page, line, draft.id)
    const longResult = await patch(page, line, draft.id, longRevision, longPatch)
    expect(longResult.ok, `${line} 长文本保存失败：${longResult.error}`).toBe(true)
    await page.reload({ waitUntil: 'domcontentloaded' })
    await settleLaunch(page)
    const reloadPreviewToggle = page.getByRole('button', { name: '预览', exact: true })
    await expect(reloadPreviewToggle).toBeVisible()
    if (await reloadPreviewToggle.getAttribute('aria-expanded') !== 'true') await reloadPreviewToggle.click()
    await expect(reloadPreviewToggle).toHaveAttribute('aria-expanded', 'true')
    await expect(page.locator('#desk-preview')).toBeVisible()
    for (const scene of profile.previewScenes) {
      const root = await selectScene(page, line, scene)
      await expectReadableGeometry(page, line, scene, root)
      if ((line === 'wechat' && scene === 'body') || (line === 'zhihu' && scene === 'detail') || (line === 'xiaohongshu' && scene === 'detail') || (line === 'weibo' && scene === 'detail')) {
        const scroll = page.locator('#desk-preview .device-screen-content:visible').first()
        const scrollSize = await scroll.evaluate((node: HTMLElement) => {
          const article = node.querySelector<HTMLElement>('.outbox-block-preview, .phone.preview-article, .note-screen, .weibo-detail')
          const body = node.querySelector<HTMLElement>('.outbox-block-body, .phone-body, .note-preview-copy, .preview-post-content')
          const read = (element: HTMLElement | null) => element ? {
            clientHeight: element.clientHeight,
            scrollHeight: element.scrollHeight,
            rectHeight: element.getBoundingClientRect().height,
            textLength: element.textContent?.length,
            flex: getComputedStyle(element).flex,
            minHeight: getComputedStyle(element).minHeight,
            overflow: getComputedStyle(element).overflow,
            lineClamp: getComputedStyle(element).webkitLineClamp,
            fontSize: getComputedStyle(element).fontSize,
            lineHeight: getComputedStyle(element).lineHeight,
            width: element.getBoundingClientRect().width / (Number.parseFloat(getComputedStyle(node.closest('.device-phone') as HTMLElement).zoom) || 1),
          } : undefined
          return {
            height: node.clientHeight,
            content: node.scrollHeight,
            zoom: getComputedStyle(node.closest('.device-phone') as HTMLElement).zoom,
            scene: read(node.querySelector<HTMLElement>('.preview-scene')),
            article: read(article ?? null),
            body: read(body ?? null),
          }
        })
        expect(scrollSize.content, `${line}/${scene} 长正文应产生真实滚动：${JSON.stringify(scrollSize)}`).toBeGreaterThan(scrollSize.height)
        await expectDockAtBottom(line, root)
        await scroll.evaluate((node: HTMLElement) => { node.scrollTop = 500 })
        await expect.poll(() => scroll.evaluate((node: HTMLElement) => node.scrollTop)).toBeGreaterThan(0)
        await expectDockAtBottom(line, root)
        if (line === 'zhihu') {
          const navBox = await root.locator('.zhihu-native-nav').boundingBox()
          const searchBox = await root.locator('[data-preview-action="zhihu-detail-search"]').boundingBox()
          const filterBox = await page.locator('#desk-preview .device-switch:visible').first().boundingBox()
          expect(navBox, '知乎导航应吸顶').not.toBeNull()
          expect(navBox!.y).toBeGreaterThanOrEqual(filterBox!.y + filterBox!.height - 1)
          expect(searchBox!.y).toBeGreaterThanOrEqual(navBox!.y - 1)
          expect(searchBox!.y + searchBox!.height).toBeLessThanOrEqual(navBox!.y + navBox!.height + 1)
          const dockInputBox = await root.locator('.zhihu-detail-actions > .preview-comment-entry').boundingBox()
          const actionBox = await root.locator('.zhihu-detail-actions .preview-actions-answer .preview-action-button').first().boundingBox()
          expect(dockInputBox && actionBox, '知乎底栏评论输入胶囊和赞同按钮应有几何区域').toBeTruthy()
          expect(dockInputBox!.x + dockInputBox!.width, '评论输入胶囊不能伸入右侧操作组').toBeLessThanOrEqual(actionBox!.x + 1)
        }
        await expectMainTabsAtBottom(line, scene, root)
        await scroll.evaluate((node: HTMLElement) => { node.scrollTop = 0 })
      } else {
        await expectMainTabsAtBottom(line, scene, root)
      }
      const scaleBaseline = scaleBaselines.get(scene)
      if (scaleBaseline) await expectSamePhoneScale(page, line, scaleBaseline)
      report.boundaryChecks.longMobile += 1
    }

    await page.setViewportSize({ width: 1716, height: 1000 })
    await page.evaluate(() => document.documentElement.style.setProperty('--spacing-preview', '280px'))
    for (const scene of profile.previewScenes) {
      const root = await selectScene(page, line, scene)
      await expectReadableGeometry(page, line, scene, root)
      const scaleBaseline = scaleBaselines.get(scene)
      if (scaleBaseline) await expectSamePhoneScale(page, line, scaleBaseline)
      report.boundaryChecks.longNarrow += 1
    }

    const empty = await createDraft(page, line)
    report.id = empty.id
    report.route = routeFor(line, profile.shape, empty.id)
    await page.goto(`${e2eOrigin()}${report.route}`, { waitUntil: 'domcontentloaded' })
    await page.evaluate(() => document.documentElement.style.setProperty('--spacing-preview', '280px'))
    for (const scene of profile.previewScenes) {
      const root = await selectScene(page, line, scene)
      if (scene === 'body' || (scene === 'detail' && ['zhihu', 'xiaohongshu', 'weibo'].includes(line))) await expectDockAtBottom(line, root)
      await expectMainTabsAtBottom(line, scene, root)
      await expectReadableGeometry(page, line, scene, root)
      report.boundaryChecks.emptyNarrow += 1
    }

    const unexpectedErrors = consoleErrors
    expect(unexpectedErrors, `${line} 控制台错误`).toEqual([])
    expect(report.boundaryChecks.longNarrow).toBe(profile.previewScenes.length)
    expect(report.boundaryChecks.longMobile).toBe(profile.previewScenes.length)
    expect(report.boundaryChecks.emptyNarrow).toBe(profile.previewScenes.length)

    report.status = report.errors.length === 0 ? 'passed' : 'failed'
    writeEvidence()
    expect(report.errors.join('\n\n'), `${line} 的预览矩阵失败`).toBe('')
  })
}
