import katex from 'katex'
import type { ImagePixelSize } from './imageSize.ts'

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

/** 文中配图。file 为空表示图像还没落到稿件里。生图说明只在稿件台使用，图注才进读者看见的正文。 */
export type FigureRecord = {
  file: string
  script: string
  caption: string
}

const FIGURE_FILE = /^[\w.-]+\.(svg|png|jpe?g|webp|gif)$/i

export type Block =
  | { type: 'section'; no: string; title: string }
  | { type: 'term'; name: string; text: string }
  | { type: 'heading'; text: string }
  | { type: 'paragraph'; text: string; theme?: '黄砖'; cost?: string }
  | { type: 'compare'; rows: { left: string; right: string }[] }
  | { type: 'steps'; items: string[]; ordered?: boolean }
  | { type: 'quote'; text: string }
  | { type: 'code'; text: string; language?: string }
  | { type: 'divider' }
  | ({ type: 'figure' } & FigureRecord)

export type BlockChanges = {
  /** 新增的块索引，用新段落落位动画。 */
  arrived: number[]
  /** 被改写或替换的旧块索引，用更新提示动画。 */
  updated: number[]
}

/**
 * 对比两次正文快照：用最长公共子序列对齐未改动的块，
 * 缺口里有旧块则记为改写，多出来的新块记为新增。插入段落不会误标后文。
 */
export function diffBlockChanges(previous: readonly Block[], next: readonly Block[]): BlockChanges {
  const n = previous.length
  const m = next.length
  const same = (i: number, j: number) => JSON.stringify(previous[i]) === JSON.stringify(next[j])
  const lcs: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0))
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      lcs[i][j] = same(i, j) ? lcs[i + 1][j + 1] + 1 : Math.max(lcs[i + 1][j], lcs[i][j + 1])
    }
  }
  const arrived: number[] = []
  const updated: number[] = []
  const matches: [number, number][] = []
  let i = 0
  let j = 0
  while (i < n && j < m) {
    if (same(i, j)) {
      matches.push([i, j])
      i += 1
      j += 1
    } else if (lcs[i + 1][j] >= lcs[i][j + 1]) {
      i += 1
    } else {
      j += 1
    }
  }
  matches.push([n, m])
  let prevIndex = 0
  let nextIndex = 0
  for (const [matchPrev, matchNext] of matches) {
    const prevCount = matchPrev - prevIndex
    const nextCount = matchNext - nextIndex
    if (nextCount > 0) {
      if (prevCount === 0) {
        for (let k = 0; k < nextCount; k += 1) arrived.push(nextIndex + k)
      } else {
        const paired = Math.min(prevCount, nextCount)
        for (let k = 0; k < paired; k += 1) updated.push(nextIndex + k)
        for (let k = paired; k < nextCount; k += 1) arrived.push(nextIndex + k)
      }
    }
    prevIndex = matchPrev + 1
    nextIndex = matchNext + 1
  }
  return { arrived, updated }
}

/** 文件名为空表示还没选定图像。像素尺寸只负责占位宽高，不判断这张图在不在。 */
export function hasFigureImage(file: string): boolean {
  return file !== ''
}

function blockString(value: unknown, field: string, sourcePath: string): string {
  if (value == null || value === '') return ''
  if (typeof value !== 'string') {
    throw new Error(`${sourcePath} ${field} 须写成带引号的字符串`)
  }
  return value
}

function blockRecord(value: unknown, sourcePath: string): Record<string, unknown> {
  if (typeof value !== 'object' || value == null || Array.isArray(value)) {
    throw new Error(`${sourcePath} 块须是对象`)
  }
  return value as Record<string, unknown>
}

function parseFigure(raw: unknown, sourcePath: string): FigureRecord {
  const row = blockRecord(raw, sourcePath)
  const file = blockString(row.file, 'file', sourcePath)
  if (file !== '' && !FIGURE_FILE.test(file)) throw new Error(`${sourcePath}.file 不合法`)
  return {
    file,
    script: blockString(row.script, 'script', sourcePath),
    caption: blockString(row.caption, 'caption', sourcePath),
  }
}

export function parseBlock(raw: unknown, sourcePath: string): Block {
  const o = blockRecord(raw, sourcePath)
  const type = o.type
  if (type === 'section') {
    return {
      type: 'section',
      no: blockString(o.no, 'no', sourcePath),
      title: blockString(o.title, 'title', sourcePath),
    }
  }
  if (type === 'term') {
    return {
      type: 'term',
      name: blockString(o.name, 'name', sourcePath),
      text: blockString(o.text, 'text', sourcePath),
    }
  }
  if (type === 'heading' || type === 'quote') {
    return { type, text: blockString(o.text, 'text', sourcePath) }
  }
  if (type === 'paragraph') {
    const text = blockString(o.text, 'text', sourcePath)
    const paragraph: Extract<Block, { type: 'paragraph' }> = { type: 'paragraph', text }
    if (o.theme != null && o.theme !== '') {
      if (o.theme !== '黄砖') throw new Error(`${sourcePath} paragraph.theme 只接受黄砖`)
      paragraph.theme = '黄砖'
    }
    if (o.cost != null && o.cost !== '') paragraph.cost = blockString(o.cost, 'cost', sourcePath)
    return paragraph
  }
  if (type === 'divider') return { type: 'divider' }
  if (type === 'code') {
    const text = blockString(o.text, 'text', sourcePath)
    if (o.language == null) return { type, text }
    return { type, text, language: blockString(o.language, 'language', sourcePath) }
  }
  if (type === 'steps') {
    if (!Array.isArray(o.items) || o.items.some((it) => typeof it !== 'string')) {
      throw new Error(`${sourcePath} steps.items 须是字符串数组`)
    }
    const steps: Block = { type: 'steps', items: o.items as string[] }
    if (o.ordered === false) steps.ordered = false
    return steps
  }
  if (type === 'compare') {
    if (!Array.isArray(o.rows)) throw new Error(`${sourcePath} compare.rows 须是数组`)
    const rows = o.rows.map((row, i) => {
      const r = blockRecord(row, `${sourcePath} rows[${i}]`)
      return {
        left: blockString(r.left, 'left', `${sourcePath} rows[${i}]`),
        right: blockString(r.right, 'right', `${sourcePath} rows[${i}]`),
      }
    })
    return { type: 'compare', rows }
  }
  if (type === 'figure') {
    return { type: 'figure', ...parseFigure(o, `${sourcePath} figure`) }
  }
  throw new Error(`${sourcePath} 块 type 不合法`)
}

const INK = '#111111'
const MUTED = '#525252'
const BRICK = '#facc15'
const TERM_BG = '#f4f4f5'
const LINE = '#e6e6e4'

/** 工作室预览跟页面令牌走。粘贴进公众号的稿仍用固定色，那边没有这些令牌。 */
function readingInk(studio: boolean): string {
  return studio ? 'var(--color-ink)' : INK
}

function readingMuted(studio: boolean): string {
  return studio ? 'var(--color-muted)' : MUTED
}

function readingFill(studio: boolean): string {
  return studio ? 'var(--color-fill)' : TERM_BG
}

function readingLine(studio: boolean): string {
  return studio ? 'var(--color-line)' : LINE
}
const FONT = "'Hiragino Sans GB','PingFang SC',sans-serif"
/** 工作室预览正文：字体由 .preview-article / .outbox-platform-preview 按语言标记提供。 */
const PREVIEW_BODY_FONT = 'var(--preview-body-font, var(--font-sans))'

function readingFont(studio: boolean): string {
  return studio ? PREVIEW_BODY_FONT : FONT
}

const SIZE = {
  term: '15px',
  caption: '13px',
  quote: '16px',
  body: '17px',
  judgment: '21px',
  section: '20px',
} as const

const FIGURE_RADIUS_PX = 14
const FIGURE_COLUMN_PX = 358

export function isBitmapFigure(file: string): boolean {
  return /\.(png|jpe?g|webp|gif)$/i.test(file)
}

export function figureCornerRadius(imageWidth: number, imageHeight: number): number {
  if (imageWidth <= 0 || imageHeight <= 0) return 0
  const r = Math.round((imageWidth * FIGURE_RADIUS_PX) / FIGURE_COLUMN_PX)
  return Math.min(r, Math.floor(Math.min(imageWidth, imageHeight) / 2))
}

export function esc(s: string): string {
  return s
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
}

const CODE_FONT = "ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,'Hiragino Sans GB','PingFang SC',monospace"
const CODE = `font-family:${CODE_FONT};font-size:0.92em;background:#f3f3f1;padding:0 4px;`

function inlineCodeStyle(studio: boolean): string {
  if (!studio) return CODE
  return `font-family:${CODE_FONT};font-size:0.92em;background:var(--color-fill);padding:0 4px;`
}

const MATH_OPTIONS = { throwOnError: false, strict: 'ignore' } as const

function renderMath(tex: string, displayMode: boolean): string {
  return katex.renderToString(tex, { ...MATH_OPTIONS, displayMode })
}

function inlineMathEnd(text: string, from: number): number {
  for (let i = from; i < text.length; i += 1) {
    if (text[i] === '\\') {
      i += 1
      continue
    }
    if (text[i] !== '$') continue
    if (i === from || /\s/.test(text[i - 1] ?? '')) continue
    // 行内公式的结束符后面紧跟数字时，按货币写法保留原样。
    if (/\d/.test(text[i + 1] ?? '')) continue
    return i
  }
  return -1
}

type InlineAtom = { html: string } | { text: string }

function inlineAtoms(text: string): InlineAtom[] {
  const atoms: InlineAtom[] = []
  let plain = ''
  const flush = () => {
    if (!plain) return
    atoms.push({ text: plain })
    plain = ''
  }
  for (let i = 0; i < text.length; ) {
    const char = text[i]
    if (char === '\\' && text[i + 1] === '$') {
      plain += '$'
      i += 2
      continue
    }
    if (char !== '$') {
      plain += char
      i += 1
      continue
    }
    if (text[i + 1] === '$') {
      const end = text.indexOf('$$', i + 2)
      if (end > i + 2 && text.slice(i + 2, end).trim() !== '') {
        flush()
        atoms.push({ html: renderMath(text.slice(i + 2, end).trim(), true) })
        i = end + 2
        continue
      }
      plain += '$'
      i += 1
      continue
    }
    const next = text[i + 1]
    if (next && !/\s/.test(next)) {
      const end = inlineMathEnd(text, i + 1)
      if (end > i + 1) {
        flush()
        atoms.push({ html: renderMath(text.slice(i + 1, end), false) })
        i = end + 1
        continue
      }
    }
    plain += '$'
    i += 1
  }
  flush()
  return atoms
}

type InlineToken = { kind: 'text' | 'html' | 'mark' | 'break'; value: string }

function pushTextTokens(tokens: InlineToken[], value: string): void {
  value.split('\n').forEach((line, lineIndex) => {
    if (lineIndex > 0) tokens.push({ kind: 'break', value: '\n' })
    line.split('**').forEach((piece, index, pieces) => {
      if (piece) tokens.push({ kind: 'text', value: piece })
      if (index < pieces.length - 1) tokens.push({ kind: 'mark', value: '**' })
    })
  })
}

function renderInlineSegment(text: string, studio: boolean): string {
  const tokens: InlineToken[] = []
  if (!studio) {
    pushTextTokens(tokens, text)
  } else {
    for (const atom of inlineAtoms(text)) {
      if ('html' in atom) tokens.push({ kind: 'html', value: atom.html })
      else pushTextTokens(tokens, atom.text)
    }
  }
  let out = ''
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i]!
    if (token.kind !== 'mark') {
      out += token.kind === 'text' ? esc(token.value) : token.value
      continue
    }
    let close = i + 1
    while (close < tokens.length && tokens[close]!.kind !== 'mark' && tokens[close]!.kind !== 'break') close += 1
    if (close < tokens.length && tokens[close]!.kind === 'mark' && close > i + 1) {
      const inner = tokens
        .slice(i + 1, close)
        .map((part) => (part.kind === 'text' ? esc(part.value) : part.value))
        .join('')
      out += `<strong>${inner}</strong>`
      i = close
      continue
    }
    out += '**'
  }
  return out
}

/** 行内约定：反引号成段是代码，段外成对 ** 是加粗；预览里再用 KaTeX 渲染 $...$ 与 $$...$$。 */
export function renderInline(s: string, studio = false): string {
  const parts = s.split('`')
  if (parts.length < 2 || parts.length % 2 === 0) return renderInlineSegment(s, studio)
  const code = inlineCodeStyle(studio)
  return parts
    .map((part, i) =>
      i % 2 === 1 ? `<code style="${code}">${esc(part)}</code>` : renderInlineSegment(part, studio),
    )
    .join('')
}

export function blocksText(blocks: Block[]): string {
  return blocks
    .map((b) => {
      switch (b.type) {
        case 'section':
          return `${b.no} ${b.title}`.trim()
        case 'term':
          return `${b.name} ${b.text}`
        case 'heading':
        case 'quote':
        case 'code':
          return b.text
        case 'paragraph':
          return b.theme === '黄砖' && b.cost?.trim() ? `${b.text}\n${b.cost}` : b.text
        case 'figure':
          return b.caption
        case 'compare':
          return b.rows.map((r) => `${r.left} ${r.right}`).join('\n')
        case 'steps':
          return b.items.join('\n')
        case 'divider':
          return ''
      }
    })
    .join('\n')
}

export function articleFigures(blocks: Block[]): FigureRecord[] {
  return blocks.flatMap((b) => {
    if (b.type === 'figure') return [{ file: b.file, script: b.script, caption: b.caption }]
    return []
  })
}

export type ArticleSection = { anchor: string; no: string; title: string }

export function articleSections(blocks: Block[]): ArticleSection[] {
  return blocks.flatMap((block, index) => {
    if (block.type !== 'section') return []
    const title = block.title.trim()
    if (!title) return []
    return [{ anchor: String(index), no: block.no.trim(), title }]
  })
}

/** 正文字数：按块文本求和，代码与图注不计；阅读时长按中文 300 字/分钟估。 */
export function articleTextLength(blocks: Block[]): number {
  let total = 0
  const add = (text: string) => {
    total += [...text.replace(/\s/g, '')].length
  }
  for (const block of blocks) {
    switch (block.type) {
      case 'heading':
      case 'quote':
        add(block.text)
        break
      case 'paragraph':
        add(block.text)
        if (block.theme === '黄砖' && block.cost) add(block.cost)
        break
      case 'term':
        add(block.name)
        add(block.text)
        break
      case 'compare':
        for (const row of block.rows) {
          add(row.left)
          add(row.right)
        }
        break
      case 'steps':
        for (const item of block.items) add(item)
        break
      default:
        break
    }
  }
  return total
}

/** 每个换行是一段；跨行的 $$ 行间公式合为同一段交给预览排版。 */
function splitParas(text: string): string[] {
  const out: string[] = []
  let display: string[] | null = null
  for (const raw of text.split('\n')) {
    const line = raw.trim()
    if (display) {
      display.push(raw)
      if (line.includes('$$')) {
        out.push(display.join('\n').trim())
        display = null
      }
      continue
    }
    if (!line) continue
    if (line.startsWith('$$') && !line.slice(2).includes('$$')) {
      display = [raw]
      continue
    }
    out.push(line)
  }
  if (display) {
    for (const raw of display) {
      const line = raw.trim()
      if (line) out.push(line)
    }
  }
  return out
}

const BLOCK_GAP = '0.85em'

function bodyStyle(last: boolean, studio: boolean): string {
  const bottom = last ? BLOCK_GAP : '0.7em'
  if (studio) {
    // 预览正文的排版由 PreviewArticle 的平台声明提供，块稿和短稿共用同一组变量。
    return `margin:0 0 ${bottom};color:${readingInk(studio)};font-family:${PREVIEW_BODY_FONT};line-height:var(--preview-body-line, 1.85);font-size:var(--preview-body-size, ${SIZE.body});`
  }
  return `margin:0 0 ${bottom};color:${readingInk(studio)};font-family:${FONT};line-height:1.85;font-size:${SIZE.body};`
}

function pTags(text: string, style: (last: boolean) => string, anchor: string | undefined, studio: boolean): string {
  const parts = splitParas(text)
  return parts
    .map((part, j) => `<p${j === 0 ? mark(anchor) : ''} style="${style(j === parts.length - 1)}">${renderInline(part, studio)}</p>`)
    .join('')
}

export type StudioCodeChrome = {
  copy: string
  copyCode: string
  expand: string
  code: string
}

const CODE_CHROME_ZH: StudioCodeChrome = {
  copy: '复制',
  copyCode: '复制代码',
  expand: '展开全文',
  code: '代码',
}

/** 按块缓存渲染结果：块对象与所处环境（模式、序号、稿件、代码按钮文案）都不变就不重排，长文打字只重排正在编辑的块。 */
const blockHtmlCache = new WeakMap<Block, Map<string, string>>()

function blockImageKey(block: Block, sizes?: Readonly<Record<string, ImagePixelSize>>): string {
  if (!sizes) return ''
  const files = block.type === 'figure' ? [block.file] : []
  return files
    .map((file) => {
      const box = sizes[file]
      return box ? `${file}:${box.width}x${box.height}` : file
    })
    .join(',')
}

function renderBlockEntries(
  blocks: Block[],
  mode: 'preview' | 'paste',
  studio: boolean,
  articleId = '',
  chrome: StudioCodeChrome = CODE_CHROME_ZH,
  sizes?: Readonly<Record<string, ImagePixelSize>>,
): { block: Block; html: string }[] {
  const chromeKey = `${chrome.copy}|${chrome.copyCode}|${chrome.expand}|${chrome.code}`
  return blocks.map((b, i) => {
    const key = `${mode}|${studio ? i : ''}|${articleId}|${chromeKey}|${blockImageKey(b, sizes)}`
    let cache = blockHtmlCache.get(b)
    if (!cache) {
      cache = new Map()
      blockHtmlCache.set(b, cache)
    }
    const hit = cache.get(key)
    if (hit !== undefined) return { block: b, html: hit }
    const html = renderBlock(b, mode, studio ? String(i) : undefined, articleId, studio, chrome, sizes)
    cache.set(key, html)
    return { block: b, html }
  })
}

function renderBlockList(
  blocks: Block[],
  mode: 'preview' | 'paste',
  studio: boolean,
  articleId = '',
  chrome: StudioCodeChrome = CODE_CHROME_ZH,
  sizes?: Readonly<Record<string, ImagePixelSize>>,
): string {
  return renderBlockEntries(blocks, mode, studio, articleId, chrome, sizes)
    .map(({ html }) => html)
    .join('')
}

export function renderBlocks(blocks: Block[], articleId?: string): string {
  return renderBlockList(blocks, 'preview', false, articleId)
}

export function renderBlocksForPaste(blocks: Block[], articleId?: string): string {
  return renderBlockList(blocks, 'paste', false, articleId)
}

export function renderStudioBlocks(
  blocks: Block[],
  articleId?: string,
  chrome: StudioCodeChrome = CODE_CHROME_ZH,
  sizes?: Readonly<Record<string, ImagePixelSize>>,
): string {
  return renderBlockList(blocks, 'preview', true, articleId, chrome, sizes)
}

/** 与 renderStudioBlocks 共用同一渲染和逐块缓存，按块返回 HTML；预览按块增量更新 DOM 时使用。 */
export function renderStudioBlockEntries(
  blocks: Block[],
  articleId?: string,
  chrome: StudioCodeChrome = CODE_CHROME_ZH,
  sizes?: Readonly<Record<string, ImagePixelSize>>,
): { block: Block; html: string }[] {
  return renderBlockEntries(blocks, 'preview', true, articleId, chrome, sizes)
}

/**
 * 纯文本稿的预览正文。和块稿共用 .phone-body 与平台排版变量，
 * 这里只做转义和保留换行，不再另写一套预览结构。
 */
export function renderPreviewText(text: string, anchor?: string): string {
  return `<p${anchor ? ` data-preview="${esc(anchor)}"` : ''} style="margin:0;white-space:pre-wrap;color:inherit;font-family:${PREVIEW_BODY_FONT};line-height:var(--preview-body-line, 1.85);font-size:var(--preview-body-size, ${SIZE.body});">${esc(text)}</p>`
}

export function embedArticleImages(html: string, images: { file: string; dataUrl: string }[], articleId = ''): string {
  let out = html
  for (const { file, dataUrl } of images) {
    const imagePath = articleId ? `${articleId}/${file}` : file
    out = out.split(`/wechat-article-images/${imagePath}`).join(dataUrl)
  }
  return out
}

function mark(anchor: string | undefined): string {
  return anchor ? ` data-preview="${esc(anchor)}"` : ''
}

/** 图注是读者在成稿里唯一能看到的配图文字，有无图像都按同一套 figcaption 排版。 */
function figureCaption(figure: FigureRecord, anchor: string | undefined, studio: boolean): string {
  const html = figure.caption.trim() ? renderInline(figure.caption, studio) : ''
  if (!html) return ''
  return `<figcaption${mark(anchor ? `${anchor}.caption` : undefined)} style="margin:10px 0 0;color:${readingMuted(studio)};font-size:${SIZE.caption};line-height:1.6;font-family:${readingFont(studio)};">${html}</figcaption>`
}

function renderPendingFigure(figure: FigureRecord, margin: string, anchor: string | undefined, studio: boolean): string {
  const script = figure.script.trim() ? renderInline(figure.script, studio) : ''
  const frame = `<div${mark(anchor ? `${anchor}.script` : undefined)} style="box-sizing:border-box;min-height:9em;margin:0;padding:12px 14px;background:${readingFill(studio)};border:1px solid ${readingLine(studio)};border-radius:${FIGURE_RADIUS_PX}px;color:${readingMuted(studio)};font-family:${readingFont(studio)};font-size:${SIZE.caption};line-height:1.6;white-space:pre-wrap;">${script}</div>`
  return `<figure${mark(anchor)} style="margin:${margin};padding:0;">${frame}${figureCaption(figure, anchor, studio)}</figure>`
}

function renderFigure(
  figure: FigureRecord,
  mode: 'preview' | 'paste',
  margin: string,
  anchor?: string,
  articleId = '',
  studio = false,
  box?: ImagePixelSize,
): string {
  const captionHtml = figure.caption.trim() ? renderInline(figure.caption, studio) : ''
  const ready = hasFigureImage(figure.file)
  if (mode === 'paste' || (!studio && !ready)) {
    return `<p${mark(anchor)} style="margin:${margin};color:${readingMuted(studio)};font-family:${FONT};line-height:1.85;font-size:${SIZE.body};">【配图，粘贴后在此处上传】${captionHtml}</p>`
  }
  if (!ready) return renderPendingFigure(figure, margin, anchor, studio)
  const imgRadius = isBitmapFigure(figure.file) ? `border-radius:${FIGURE_RADIUS_PX}px;` : ''
  const imagePath = articleId ? `${esc(articleId)}/${esc(figure.file)}` : esc(figure.file)
  const lazy = studio ? ' loading="lazy" decoding="async"' : ''
  const ratio = studio && box ? ` width="${box.width}" height="${box.height}"` : ''
  return `<figure${mark(anchor)} style="margin:${margin};padding:0;"><img${lazy}${ratio} src="/wechat-article-images/${imagePath}" alt="${esc(figure.caption)}" style="display:block;width:100%;height:auto;${imgRadius}"/>${figureCaption(figure, anchor, studio)}</figure>`
}

const JS_KEYWORDS = new Set([
  'await', 'async', 'const', 'let', 'var', 'function', 'return', 'if', 'else', 'try', 'catch',
  'finally', 'throw', 'new', 'class', 'extends', 'import', 'from', 'export', 'default', 'for',
  'while', 'of', 'in', 'switch', 'case', 'break', 'continue', 'typeof', 'instanceof',
])
const JS_LITERALS = new Set(['true', 'false', 'null', 'undefined'])

function codeTokenColor(kind: 'comment' | 'string' | 'keyword' | 'literal', studio: boolean): string {
  if (!studio) {
    if (kind === 'comment') return '#6b7280'
    if (kind === 'string') return '#2f6b45'
    if (kind === 'keyword') return '#7c3aed'
    return '#1d4ed8'
  }
  if (kind === 'comment') return 'var(--color-muted)'
  if (kind === 'string') return 'var(--color-published)'
  if (kind === 'keyword') return 'var(--color-ai)'
  return 'var(--color-accent)'
}

/** 只高亮显式声明的 JavaScript；其他语言与无语言代码保留为纯等宽文本。 */
function highlightCode(source: string, language: string | undefined, studio: boolean): string {
  const normalized = language?.trim().toLowerCase()
  if (normalized !== 'javascript' && normalized !== 'js') return esc(source)
  const tokens = /(\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\[\s\S]|[^"\\])*"|'(?:\\[\s\S]|[^'\\])*'|`(?:\\[\s\S]|[^`\\])*`|\b[A-Za-z_$][\w$]*\b|\b\d+(?:\.\d+)?\b)/g
  let html = ''
  let at = 0
  for (const match of source.matchAll(tokens)) {
    const token = match[0]
    const index = match.index
    html += esc(source.slice(at, index))
    const kind = token.startsWith('//') || token.startsWith('/*')
      ? 'comment'
      : token.startsWith('"') || token.startsWith("'") || token.startsWith('`')
        ? 'string'
        : JS_KEYWORDS.has(token)
          ? 'keyword'
          : JS_LITERALS.has(token) || /^\d/.test(token)
            ? 'literal'
            : undefined
    html += kind ? `<span style="color:${codeTokenColor(kind, studio)};">${esc(token)}</span>` : esc(token)
    at = index + token.length
  }
  return html + esc(source.slice(at))
}

function renderCodeBlock(
  block: Extract<Block, { type: 'code' }>,
  mode: 'preview' | 'paste',
  anchor: string | undefined,
  studio: boolean,
  chrome: StudioCodeChrome,
): string {
  if (mode === 'paste') {
    return `<pre${mark(anchor)} style="margin:0.2em 0 ${BLOCK_GAP};padding:12px 14px;background:#fff;color:#27272a;font-family:${CODE_FONT};font-size:13px;line-height:1.6;tab-size:2;white-space:pre;overflow:auto;"><code style="font:inherit;white-space:inherit;">${esc(block.text)}</code></pre>`
  }
  const declared = block.language?.trim() ?? ''
  const normalized = declared.toLowerCase()
  const language = normalized === 'javascript' || normalized === 'js' ? 'JavaScript' : declared
  const long = block.text.split('\n').length > 8
  const figureClass = studio ? ` class="code-block${long ? ' is-long' : ''}"` : ''
  const languageAttribute = studio && declared ? ` data-language="${esc(declared)}"` : ''
  const actions = studio
    ? `<span class="code-block-actions"><button type="button" class="code-block-action" data-code-action="copy" aria-label="${esc(chrome.copyCode)}" aria-live="polite">${esc(chrome.copy)}</button>${long ? `<button type="button" class="code-block-action" data-code-action="expand" aria-expanded="false">${esc(chrome.expand)}</button>` : ''}</span>`
    : ''
  const fallbackLanguage = studio ? chrome.code : '代码'
  const codeBorder = studio ? 'var(--color-line)' : '#e4e4e7'
  const codePaper = studio ? 'var(--color-surface)' : '#fff'
  const codeInk = studio ? 'var(--color-ink)' : '#27272a'
  const codeFill = readingFill(studio)
  const codeMuted = readingMuted(studio)
  const caption = studio || declared
    ? `<figcaption${studio ? ' class="code-block-head"' : ''} style="margin:0;padding:6px 10px;display:flex;align-items:center;justify-content:space-between;gap:8px;border-bottom:1px solid ${codeBorder};background:${codeFill};color:${codeMuted};font-family:${readingFont(studio)};font-size:12px;line-height:1.4;"><span${studio ? ' class="code-block-language"' : ''}>${esc(language || fallbackLanguage)}</span>${actions}</figcaption>`
    : ''
  return `<figure${mark(anchor)}${figureClass}${languageAttribute} style="margin:0.2em 0 ${BLOCK_GAP};padding:0;overflow:hidden;border:1px solid ${codeBorder};border-radius:6px;background:${codePaper};">${caption}<pre${studio ? ' class="code-block-scroll"' : ''} style="margin:0;padding:12px 14px;background:${codePaper};color:${codeInk};font-family:${CODE_FONT};font-size:13px;line-height:1.6;tab-size:2;white-space:pre;${studio ? '' : 'overflow:auto;'}"><code${studio ? ' class="code-block-source" data-code-source' : ''} style="font:inherit;white-space:inherit;">${highlightCode(block.text, declared, studio)}</code></pre></figure>`
}

function renderBlock(
  b: Block,
  mode: 'preview' | 'paste',
  anchor: string | undefined,
  articleId: string,
  studio: boolean,
  chrome: StudioCodeChrome = CODE_CHROME_ZH,
  sizes?: Readonly<Record<string, ImagePixelSize>>,
): string {
  switch (b.type) {
    case 'section': {
      const no = b.no.trim() ? `<span style="color:${BRICK};margin-right:0.4em;">${esc(b.no)}</span>` : ''
      return `<section${mark(anchor)} style="margin:2.2em 0 1em;padding:14px 16px;background:${INK};"><h2 style="margin:0;font-family:${readingFont(studio)};font-size:${SIZE.section};color:#fff;font-weight:600;line-height:1.35;">${no}${studio ? renderInline(b.title, true) : esc(b.title)}</h2></section>`
    }
    case 'term':
      return `<p style="margin:0 0 ${BLOCK_GAP};padding:12px 14px;background:${readingFill(studio)};font-family:${readingFont(studio)};line-height:1.7;"><span${mark(anchor ? `${anchor}.name` : undefined)} style="font-weight:600;color:${readingInk(studio)};font-size:${SIZE.term};margin-right:0.5em;">${studio ? renderInline(b.name, true) : esc(b.name)}&nbsp;</span><span${mark(anchor ? `${anchor}.text` : undefined)} style="font-size:${SIZE.term};color:${readingMuted(studio)};">${renderInline(b.text, studio)}</span></p>`
    case 'heading':
      return `<h3${mark(anchor)} style="margin:2em 0 0.35em;font-family:${readingFont(studio)};font-size:${SIZE.body};color:${readingInk(studio)};font-weight:600;line-height:1.4;">${renderInline(b.text, studio)}</h3>`
    case 'paragraph':
      if (b.theme === '黄砖') {
        const costs = splitParas(b.cost ?? '')
        const hasCost = costs.length > 0
        const judgments = pTags(
          b.text,
          (last) =>
            `margin:0 0 ${last && !hasCost ? '0' : '0.55em'};color:${INK};font-family:${readingFont(studio)};line-height:1.4;font-size:${SIZE.judgment};font-weight:700;`,
          anchor,
          studio,
        )
        const costHtml = costs
          .map(
            (part, j) =>
              `<p${j === 0 ? mark(anchor ? `${anchor}.cost` : undefined) : ''} style="margin:0 0 ${j === costs.length - 1 ? '0' : '0.55em'};color:${INK};font-family:${readingFont(studio)};line-height:1.4;font-size:${SIZE.judgment};font-weight:700;">${renderInline(part, studio)}</p>`,
          )
          .join('')
        return `<section style="margin:0 0 ${BLOCK_GAP};padding:16px 14px;background:${BRICK};">${judgments}${costHtml}</section>`
      }
      return pTags(b.text, (last) => bodyStyle(last, studio), anchor, studio)
    case 'compare': {
      const rows = b.rows
        .map((r, i) => {
          const last = i === b.rows.length - 1
          return `<p style="margin:0;padding:11px 0 12px;${last ? '' : `border-bottom:1px solid ${readingLine(studio)};`}font-size:${SIZE.term};line-height:1.7;"><strong${mark(anchor ? `${anchor}.r${i}l` : undefined)} style="margin-right:0.6em;color:${readingInk(studio)};font-weight:600;">${renderInline(r.left, studio)}</strong><span${mark(anchor ? `${anchor}.r${i}r` : undefined)} style="color:${readingMuted(studio)};">${renderInline(r.right, studio)}</span></p>`
        })
        .join('')
      return `<section style="margin:0.2em 0 ${BLOCK_GAP};padding:2px 14px;background:${readingFill(studio)};">${rows}</section>`
    }
    case 'steps': {
      const ordered = b.ordered !== false
      const listStyle = ordered ? 'decimal' : 'disc'
      const tag = ordered ? 'ol' : 'ul'
      const lis = b.items
        .map((it, i) => {
          const last = i === b.items.length - 1
          const text = splitParas(it).map((part) => renderInline(part, studio)).join('')
          return `<li${mark(anchor ? `${anchor}.i${i}` : undefined)} style="margin:${last ? '0' : '0 0 0.65em'};color:${readingInk(studio)};font-size:${SIZE.body};line-height:1.85;">${text}</li>`
        })
        .join('')
      return `<${tag} style="margin:0.2em 0 ${BLOCK_GAP};padding-left:1.5em;list-style:${listStyle};font-family:${readingFont(studio)};line-height:1.85;color:${readingInk(studio)};">${lis}</${tag}>`
    }
    case 'code':
      return renderCodeBlock(b, mode, anchor, studio, chrome)
    case 'quote': {
      const paragraphs = splitParas(b.text)
      return `<blockquote${mark(anchor)} style="margin:0.2em 0 ${BLOCK_GAP};padding:2px 0 2px 14px;border-left:2px solid ${readingMuted(studio)};color:${readingMuted(studio)};font-size:${SIZE.quote};line-height:1.7;font-family:${readingFont(studio)};">${paragraphs
        .map((part, index) => `<p style="margin:0 0 ${index === paragraphs.length - 1 ? '0' : '0.55em'};">${renderInline(part, studio)}</p>`)
        .join('')}</blockquote>`
    }
    case 'figure':
      return renderFigure(b, mode, '0 0 1.4em', anchor, articleId, studio, sizes?.[b.file])
    case 'divider':
      return `<hr${mark(anchor)} style="margin:2em 0;border:0;border-top:1px solid ${readingLine(studio)};height:0;">`
  }
}

function zhihuPara(text: string, anchor: string | undefined, studio: boolean, role?: PreviewRole): string {
  return `<p${mark(anchor)}${role ? ` data-preview-role="${role}"` : ''}>${renderInline(text, studio)}</p>`
}

function zhihuList(tag: 'ol' | 'ul', items: string[], anchor: string | undefined, studio: boolean): string {
  const lis = items
    .map((item, i) => `<li${mark(anchor ? `${anchor}.i${i}` : undefined)}>${renderInline(item, studio)}</li>`)
    .join('\n')
  return `<${tag}>\n${lis}\n</${tag}>`
}

/** 知乎粘贴稿：语义 HTML、零内联样式（知乎编辑器只吃标签与层级），结构块按语义近似兜底。工作室预览才画出还没有图像的占位。 */
function renderZhihuBlock(b: Block, anchor: string | undefined, studio = false, articleId = '', leadRole?: PreviewRole, figureRole?: PreviewRole): string {
  switch (b.type) {
    case 'section': {
      const title = `${b.no.trim()} ${b.title.trim()}`.trim()
      return `<h2${mark(anchor)}>${renderInline(title, studio)}</h2>`
    }
    case 'term':
      return `<p${mark(anchor ? `${anchor}.name` : undefined)}><strong>${renderInline(b.name, studio)}</strong> ${renderInline(b.text, studio)}</p>`
    case 'heading':
      return `<h3${mark(anchor)}>${renderInline(b.text, studio)}</h3>`
    case 'paragraph': {
      if (b.theme !== '黄砖') {
        return splitParas(b.text)
          .map((part, j) => zhihuPara(part, j === 0 ? anchor : undefined, studio, j === 0 ? leadRole : undefined))
          .join('\n')
      }
      const costs = splitParas(b.cost ?? '')
      const lead = `<p${mark(anchor)}${leadRole ? ` data-preview-role="${leadRole}"` : ''}><strong>${renderInline(b.text, studio)}</strong></p>`
      if (costs.length === 0) return lead
      return `${lead}\n${costs.map((part, j) => zhihuPara(part, j === 0 && anchor ? `${anchor}.cost` : undefined, studio)).join('\n')}`
    }
    case 'compare': {
      const lis = b.rows
        .map((row, i) => `<li${mark(anchor ? `${anchor}.r${i}` : undefined)}><strong>${renderInline(row.left, studio)}</strong> ${renderInline(row.right, studio)}</li>`)
        .join('\n')
      return `<ul>\n${lis}\n</ul>`
    }
    case 'steps':
      return zhihuList(b.ordered === false ? 'ul' : 'ol', b.items, anchor, studio)
    case 'code':
      return `<pre${mark(anchor)}><code>${esc(b.text)}</code></pre>`
    case 'quote':
      return `<blockquote${mark(anchor)}>${splitParas(b.text).map((part) => zhihuPara(part, undefined, studio)).join('\n')}</blockquote>`
    case 'figure': {
      if (!studio) return `<p${mark(anchor)}>【配图，粘贴后在此处上传】${renderInline(b.caption)}</p>`
      if (!hasFigureImage(b.file)) return renderPendingFigure(b, '0 0 1.4em', anchor, true)
      const caption = b.caption.trim() ? renderInline(b.caption, true) : ''
      const figcaption = caption ? `<figcaption${mark(anchor ? `${anchor}.caption` : undefined)}>${caption}</figcaption>` : ''
      const imagePath = articleId ? `${esc(articleId)}/${esc(b.file)}` : esc(b.file)
      const role = figureRole ? ` data-preview-role="${figureRole}"` : ''
      return `<figure${mark(anchor)}><img loading="lazy" decoding="async"${role} src="/wechat-article-images/${imagePath}" alt="${esc(b.caption)}"/>${figcaption}</figure>`
    }
    case 'divider':
      return `<hr${mark(anchor)}>`
  }
}

export function renderZhihuBlocks(blocks: Block[]): string {
  return blocks.map((b) => renderZhihuBlock(b, undefined)).join('\n')
}

function markdownParagraphs(text: string): string {
  return splitParas(text).join('\n\n')
}

function markdownQuote(text: string): string {
  return splitParas(text)
    .map((part) => part.split('\n').map((line) => `> ${line}`).join('\n'))
    .join('\n>\n')
}

/** 少数派预上传配图后，按文件查站内 CDN 地址；其余 Markdown 平台仍保留手工占位。 */
export type MarkdownFigureUrl = (file: string) => string | undefined

/** V2EX、掘金、小众软件与少数派的粘贴稿：结构块现渲染成 Markdown，不另存一份正文。 */
function renderMarkdownBlock(b: Block, figureUrl?: MarkdownFigureUrl): string {
  switch (b.type) {
    case 'section': {
      const title = `${b.no.trim()} ${b.title.trim()}`.trim()
      return `## ${title}`
    }
    case 'term':
      return `**${b.name.trim()}** ${b.text.trim()}`.trim()
    case 'heading':
      return `### ${b.text.trim()}`
    case 'paragraph': {
      const body = b.theme === '黄砖' ? `**${b.text.trim()}**` : markdownParagraphs(b.text)
      const cost = b.theme === '黄砖' ? (b.cost?.trim() ?? '') : ''
      return cost ? `${body}\n\n${cost}` : body
    }
    case 'compare':
      return b.rows.map((row) => `- **${row.left.trim()}** ${row.right.trim()}`.trim()).join('\n')
    case 'steps':
      return b.items
        .map((item, index) => (b.ordered === false ? `- ${item.trim()}` : `${index + 1}. ${item.trim()}`))
        .join('\n')
    case 'code':
      return `\`\`\`${b.language ?? ''}\n${b.text.replace(/\n$/, '')}\n\`\`\``
    case 'quote':
      return markdownQuote(b.text)
    case 'figure': {
      const caption = b.caption.trim()
      const url = b.file ? figureUrl?.(b.file) : undefined
      if (url) return `![](${url})${caption ? `\n\n${caption}` : ''}`
      return `【配图，粘贴后在此处上传】${caption}`.trim()
    }
    case 'divider':
      return '---'
  }
}

export function renderMarkdownBlocks(blocks: Block[], figureUrl?: MarkdownFigureUrl): string {
  return blocks.map((b) => renderMarkdownBlock(b, figureUrl)).filter((part) => part.trim() !== '').join('\n\n')
}

export type StudioPreviewRoles = {
  /** 第一段正文共享信息流摘要角色。 */
  leadRole?: PreviewRole
  /** 第一张已选图共享信息流封面角色。 */
  figureRole?: PreviewRole
}

export function renderZhihuStudioBlocks(
  blocks: Block[],
  articleId = '',
  chrome: StudioCodeChrome = CODE_CHROME_ZH,
  previewRoles: StudioPreviewRoles = {},
): string {
  let leadMarked = false
  let figureMarked = false
  return blocks.map((b, i) => {
    const role = previewRoles.leadRole && !leadMarked && b.type === 'paragraph' ? previewRoles.leadRole : undefined
    if (role) leadMarked = true
    const figureRole = previewRoles.figureRole && !figureMarked && b.type === 'figure' && hasFigureImage(b.file) ? previewRoles.figureRole : undefined
    if (figureRole) figureMarked = true
    return b.type === 'code'
      ? renderCodeBlock(b, 'preview', String(i), true, chrome)
      : renderZhihuBlock(b, String(i), true, articleId, role, figureRole)
  }).join('\n')
}
