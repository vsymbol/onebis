import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import type { Block } from '../../src/core/blocks.ts'
import { HEAD_COVER, HEAD_DIGEST, HEAD_TITLE } from '../../src/core/preview.ts'
import { copyZh } from '../../web/src/lib/copy/zh.ts'
import { isPiecePath } from '../../web/src/lib/labels.ts'
import {
  blockOutline,
  FIELD_ANCHOR,
  filmOutline,
  notesOutline,
  postOutline,
  xiaohongshuOutline,
} from '../../web/src/desk/outline.ts'
import { outboxOutline, outboxView } from '../../web/src/desk/outboxView.ts'

const root = dirname(fileURLToPath(import.meta.url))
const web = (file: string) => readFileSync(join(root, '../../web/src', file), 'utf8')

const blocks: Block[] = [
  { type: 'paragraph', text: '开篇。' },
  { type: 'section', no: '01', title: '第一节' },
  { type: 'paragraph', text: '第一节正文。' },
  { type: 'section', no: '02', title: '第二节' },
]

test('公众号目录按标题、封面、正文分节、摘要、发布信息、发布记录排', () => {
  const outline = blockOutline(blocks, copyZh, {
    cover: true,
    summary: true,
    summaryAnchor: HEAD_DIGEST,
    info: true,
    ship: true,
  })
  expect(outline.map((row) => row.anchor)).toEqual([
    HEAD_TITLE,
    HEAD_COVER,
    '1',
    '3',
    HEAD_DIGEST,
    FIELD_ANCHOR.meta,
    FIELD_ANCHOR.ship,
  ])
  expect(outline[2]).toEqual({ anchor: '1', title: '第一节', no: '01' })
  expect(outline.find((row) => row.anchor === FIELD_ANCHOR.meta)?.title).toBe(copyZh.platformField.infoGroup)
  expect(outline.at(-1)?.title).toBe(copyZh.ship.record)
})

test('长文稿目录未选摘要、封面和发布信息时只列标题、分节与发布记录', () => {
  const outline = blockOutline(blocks, copyZh, { ship: true })
  expect(outline.map((row) => row.anchor)).toEqual([HEAD_TITLE, '1', '3', FIELD_ANCHOR.ship])
})

test('少数派与掘金目录按稿面顺序列出封面、摘要和发布信息', () => {
  for (const line of ['sspai', 'juejin'] as const) {
    const outline = outboxOutline(outboxView(line, copyZh), blocks, copyZh)
    expect(outline.map((row) => row.anchor), line).toEqual([
      HEAD_TITLE,
      HEAD_COVER,
      '1',
      '3',
      `${FIELD_ANCHOR.meta}.summary`,
      FIELD_ANCHOR.meta,
      FIELD_ANCHOR.ship,
    ])
    expect(outline.find((row) => row.anchor === HEAD_COVER)?.title, line).toBe(copyZh.field.cover)
    expect(outline.find((row) => row.anchor === `${FIELD_ANCHOR.meta}.summary`)?.title, line).toBe(copyZh.field.digest)
    expect(outline.find((row) => row.anchor === FIELD_ANCHOR.meta)?.title, line).toBe(copyZh.platformField.infoGroup)
  }
})

test('其余块稿平台按各自字段生成目录', () => {
  const v2ex = outboxOutline(outboxView('v2ex', copyZh), blocks, copyZh)
  expect(v2ex.map((row) => row.anchor)).toEqual([HEAD_TITLE, '1', '3', FIELD_ANCHOR.meta, FIELD_ANCHOR.ship])
  const appinn = outboxOutline(outboxView('appinn', copyZh), blocks, copyZh)
  expect(appinn.map((row) => row.anchor)).toEqual([
    HEAD_TITLE,
    '1',
    '3',
    `${FIELD_ANCHOR.meta}.summary`,
    FIELD_ANCHOR.meta,
    FIELD_ANCHOR.ship,
  ])
  const zhihu = outboxOutline(outboxView('zhihu', copyZh), blocks, copyZh)
  expect(zhihu.map((row) => row.anchor)).toEqual([HEAD_TITLE, '1', '3', FIELD_ANCHOR.ship])
})

test('图文、动态和视频的目录按各自的稿面结构排', () => {
  expect(xiaohongshuOutline(copyZh).map((row) => row.anchor)).toEqual([
    FIELD_ANCHOR.images,
    HEAD_TITLE,
    FIELD_ANCHOR.body,
    FIELD_ANCHOR.topics,
    FIELD_ANCHOR.ship,
  ])
  expect(postOutline(copyZh).map((row) => row.anchor)).toEqual([FIELD_ANCHOR.body, FIELD_ANCHOR.ship])
  expect(filmOutline(copyZh).map((row) => row.anchor)).toEqual([
    FIELD_ANCHOR.cut,
    `${FIELD_ANCHOR.meta}.cover`,
    HEAD_TITLE,
    FIELD_ANCHOR.caption,
    FIELD_ANCHOR.topics,
    `${FIELD_ANCHOR.meta}.location`,
    FIELD_ANCHOR.ship,
  ])
})

test('底稿目录逐栏位编号，锚点和编辑区的 data-edit 同形', () => {
  const outline = notesOutline([
    { name: 'position', label: '定位' },
    { name: 'facts', label: '事实' },
  ])
  expect(outline).toEqual([
    { anchor: `${FIELD_ANCHOR.notes}.0`, title: '定位' },
    { anchor: `${FIELD_ANCHOR.notes}.1`, title: '事实' },
  ])
})

test('命令面板只在打开的稿件页挂当前稿动作', () => {
  for (const path of [
    '/wechat/articles/01',
    '/xiaohongshu/notes/01',
    '/x/posts/01',
    '/zhihu/articles/01',
    '/sspai/articles/01',
    '/v2ex/articles/01',
    '/juejin/articles/01',
    '/appinn/articles/01',
    '/jike/posts/01',
    '/douyin/films/edu-01',
  ]) {
    expect(isPiecePath(path), path).toBe(true)
  }
  for (const path of ['/wechat', '/xiaohongshu/notes', '/sspai/articles', '/douyin/films', '/']) {
    expect(isPiecePath(path), path).toBe(false)
  }
})

test('资料页目录和稿内目录用同一个组件', () => {
  const layout = web('editor/DocLayout.tsx')
  expect(layout).toMatch(/<DocOutline/)
  expect(layout.includes('hit-row')).toBe(false)
  expect(layout.includes('is-nav')).toBe(false)
  const outline = web('desk/outline.ts')
  expect(outline.includes('outlineNoColumn')).toBe(false)
  const css = web('styles/components.css')
  expect(css).toMatch(/\.toc-scroll \.pick-outline-list \{\s*margin: 0;\s*\}/)
  expect(css).toMatch(/\.pick-outline-item \{[^}]*\n\s*height: --spacing\(7\);/)
  expect(css.includes('--outline-no')).toBe(false)
  expect(css.includes('grid-template-columns: 2em minmax(0, 1fr)')).toBe(false)
  expect(web('desk/DocOutline.tsx')).toMatch(/section\.no \? <span className="pick-outline-no">\{section\.no\}<\/span>/)
  expect(css).toMatch(/\.channel-kit-item \{[^}]*\n\s*align-items: flex-start;/)
})

test('筛选切换会重新挑默认稿', () => {
  // 只盯 id/rows 时，从空筛选切到有稿的筛选不会触发默认稿，中栏会一直停在骨架。
  const nav = web('desk/useDeskListNav.ts')
  expect(nav).toMatch(/\[id, rows, stageFilter\]/)
})

test('没有稿件时中栏和右栏共用同一条顶', () => {
  const page = web('desk/DeskPage.tsx')
  expect(page).toMatch(/DeskPaneShell/)
  expect(page).toMatch(/DeskPreviewEmpty/)
  for (const file of ['pages/WechatArticles.tsx', 'pages/OutboxDesk.tsx', 'pages/DouyinDesk.tsx']) {
    const src = web(file)
    expect(src, file).toMatch(/DeskMiddlePane/)
    expect(src, file).not.toMatch(/emptyText=/)
  }
  const panes = web('desk/DeskPanes.tsx')
  expect(panes).toMatch(/desk-pane-head/)
  expect(panes).not.toMatch(/pane-label/)
  expect(web('desk/DeskList.tsx')).not.toMatch(/emptyText/)
})

test('没有稿件时中栏正文区整块留白，不写文案也不放新建按钮', () => {
  // 新建入口只在左栏页头；中栏不挂栏目名、不写标题、不放按钮，空态组件、样式和文案 key 一并撤掉。
  expect(() => web('desk/DeskEmptyCreate.tsx')).toThrow()
  for (const file of ['pages/WechatArticles.tsx', 'pages/OutboxDesk.tsx', 'pages/DouyinDesk.tsx']) {
    expect(web(file), file).not.toMatch(/DeskEmptyCreate|copy\.newManuscript|copy\.home\.empty/)
  }
  expect(web('pages/WechatArticles.tsx')).toMatch(/noDocPane\(null\)/)
  for (const file of ['pages/DouyinDesk.tsx', 'pages/OutboxDesk.tsx']) {
    expect(web(file), file).toMatch(/noDocPane\(id \|\| !emptyVisible \? <PageLoading \/> : null\)/)
  }
  const css = web('styles/components.css')
  expect(css).not.toMatch(/\.desk-empty\b|\.pane-label\b/)
  // 右栏预览空态仍用同一条进入动效。
  expect(css).toMatch(
    /@media \(prefers-reduced-motion: no-preference\) \{\s*\.preview-empty \{\s*animation: preview-empty-in var\(--duration-panel\) var\(--ease-effect\) both;/,
  )
  expect(web('components/deskMarks.tsx')).not.toMatch(/fileText|FileTextMark/)
})

test('六个渠道的稿件台共用同一套三栏基建', () => {
  const desks = ['pages/WechatArticles.tsx', 'pages/OutboxDesk.tsx', 'pages/DouyinDesk.tsx']
  for (const file of desks) {
    const src = file === 'pages/WechatArticles.tsx' ? `${web(file)}\n${web('editor/WechatEditor.tsx')}` : web(file)
    expect(src, file).toMatch(/DeskPanes/)
    expect(src, file).toMatch(/BodyCard/)
    expect(src, file).toMatch(/DocOutline/)
    expect(src, file).toMatch(/useDeskPreview/)
    expect(src, file).toMatch(/DocHeader/)
    expect(src, file).toMatch(/useDeskListNav/)
    expect(src, file).toMatch(/FIELD_ANCHOR/)
    expect(web(file).includes('renderMeta'), file).toBe(false)
    expect(src.includes('EditorLayout'), file).toBe(false)
  }
  const douyin = web('pages/DouyinDesk.tsx')
  expect(douyin).toMatch(/FilmPreview/)
  expect(douyin).toMatch(/PreviewPane/)
  const panes = web('desk/DeskPanes.tsx')
  expect(panes).toMatch(/Activity/)
  expect(panes).toMatch(/pane-list/)
  expect(panes).toMatch(/pane-preview-close/)
  expect(panes.includes('outline')).toBe(false)
  expect(panes.includes('createContext')).toBe(false)
  const list = web('desk/DeskList.tsx')
  expect(list).toMatch(/outline\?: ReactNode/)
  expect(list).toMatch(/pick-outline-drawer/)
  expect(list).toMatch(/closing\?\.id === row\.id \? closing\.element : null/)
  expect(list).toMatch(/calendarDay\(row\.updatedAt\)/)
  expect(list.includes('renderMeta')).toBe(false)
  expect(list.includes('useDeskOutline')).toBe(false)
  for (const file of [...desks, 'editor/WechatEditor.tsx']) {
    const src = web(file)
    expect(src, file).toMatch(/renderList/)
    expect(src.includes('useDeskOutline'), file).toBe(false)
  }
})
