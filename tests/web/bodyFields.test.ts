import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, expect } from 'vitest';
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Block } from '../../src/core/blocks.ts'
import { BODY_INSERT_OPTIONS } from '../../src/core/bodyList.ts'
import { BRICK_LABEL, HEAD_LOCK_REASON, LAYOUT_LABEL, ROLE_LABEL } from '../../web/src/lib/labels.ts'
import { ArticleBodyFields, BodyCard } from '../../web/src/pages/ArticleBodyFields.tsx'
import { LocaleProvider } from '../../web/src/lib/locale.tsx'
import { TooltipProvider } from '../../web/src/ui/Tooltip.tsx'

function htmlOf(blocks: Block[], locked = false) {
  return renderToStaticMarkup(
    createElement(
      LocaleProvider,
      null,
      createElement(
        TooltipProvider,
        null,
        createElement(ArticleBodyFields, {
          articleId: '01',
          blocks,
          locked,
          copyEnabled: true,
          onChange: () => {},
          onSeek: () => {},
          onZoom: () => {},
          onCopyImage: async () => 'copied' as const,
          onCommit: () => {},
          savedAnchor: '',
        }),
      ),
    ),
  )
}

function chromeCount(html: string, label: string) {
  return html.split(`class="body-chrome">${label}<`).length - 1
}

function cardNameCount(html: string, label: string) {
  // 名条 = 可选拖拽把手 + 字形符号 svg + 文字标 span（双编码）
  const re = new RegExp(`class="body-card-name">(?:<span class="body-tools">[\\s\\S]*?</span>)?<svg[\\s\\S]*?<span>${label}</span>`)
  return (html.match(new RegExp(re, 'g')) ?? []).length
}

test('固定栏把不能增删的原因放在字段名旁', () => {
  const html = renderToStaticMarkup(
    createElement(
      LocaleProvider,
      null,
      createElement(
        TooltipProvider,
        null,
        createElement(BodyCard, { name: '标题', tone: 'head', lockReason: HEAD_LOCK_REASON.title, children: '格子' }),
      ),
    ),
  )
  expect(html.includes('>更多<')).toBe(false)
  expect(html).toMatch(/class="body-card-lock"/)
  expect(html).toMatch(/aria-label="公众号稿始终保留标题，可以修改文字"/)
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../web/src')
  const source = readFileSync(path.join(root, 'pages/ArticleBodyFields.tsx'), 'utf8')
  expect(source.includes('label: lockReason')).toBe(false)
  expect(source).toMatch(/function FieldLock/)
  const body = htmlOf([{ type: 'paragraph', text: '甲。' }])
  expect(body.includes('body-card-lock')).toBe(false)
})

test('左页边先写层级，再写这一级的砖', () => {
  const html = htmlOf([
    { type: 'paragraph', text: '第一段。' },
    { type: 'paragraph', text: '第二段。' },
    { type: 'heading', text: '先听完' },
    { type: 'paragraph', text: '甲。' },
    { type: 'paragraph', text: '乙。' },
    { type: 'quote', text: '引一句。' },
    { type: 'divider' },
    { type: 'paragraph', text: '先确认。', theme: '黄砖', cost: '人回来不等于买成。' },
    { type: 'term', name: '同步返回', text: '付款页把人送回来。' },
    { type: 'compare', rows: [{ left: '当场能说', right: '事后再补' }] },
    { type: 'steps', items: ['听完', '再开口'] },
    { type: 'section', no: '1', title: '这一章' },
    { type: 'figure', file: 'a.jpg', title: '', script: '', caption: '对方面前摊开手机。' },
  ])
  expect(cardNameCount(html, LAYOUT_LABEL.heading)).toBe(1)
  expect(cardNameCount(html, LAYOUT_LABEL.quote)).toBe(1)
  expect(cardNameCount(html, LAYOUT_LABEL.term)).toBe(1)
  expect(cardNameCount(html, LAYOUT_LABEL.section)).toBe(1)
  expect(cardNameCount(html, LAYOUT_LABEL.divider)).toBe(1)
  expect(cardNameCount(html, LAYOUT_LABEL.compare)).toBe(1)
  expect(cardNameCount(html, LAYOUT_LABEL.steps)).toBe(1)
  expect(cardNameCount(html, LAYOUT_LABEL.figure)).toBe(1)
  expect(chromeCount(html, LAYOUT_LABEL.heading)).toBe(0)
  expect(chromeCount(html, ROLE_LABEL.judgment)).toBe(0)
  expect(chromeCount(html, ROLE_LABEL.cost)).toBe(0)
  expect(html.split(`class="body-duty">${ROLE_LABEL.scene}<`).length - 1).toBe(0)
  expect(html.split(`class="body-duty">${ROLE_LABEL.judgment}<`).length - 1).toBe(0)
  expect(html.split(`class="body-duty">${ROLE_LABEL.cost}<`).length - 1).toBe(0)
  expect(html.split(`class="body-duty">${ROLE_LABEL.termText}<`).length - 1).toBe(0)
  expect(html.split(`class="body-col">${ROLE_LABEL.compareItem}<`).length - 1).toBe(1)
  expect(html.split(`class="body-col">${ROLE_LABEL.compareNote}<`).length - 1).toBe(1)
  expect(html.split(`class="body-card-style">${BRICK_LABEL.black}<`).length - 1).toBe(1)
  expect(html.split(`class="body-card-style">${BRICK_LABEL.yellow}<`).length - 1).toBe(1)
  expect(html.split(`class="body-card-style">${BRICK_LABEL.gray}<`).length - 1).toBe(1)
  expect(cardNameCount(html, LAYOUT_LABEL.paragraph) >= 1).toBeTruthy()
  expect(html.includes('aria-label="版式"')).toBe(false)
  expect(html.includes('职责')).toBe(false)
  expect(html.includes('改这一格')).toBe(false)
  expect(html).toMatch(/data-edit="12.caption"/)
  expect(html).toMatch(/data-edit="11.no"/)
  expect(html).toMatch(/class="body-index-input"/)
  expect(html).toMatch(/data-edit="12"/)
  expect(html.includes('body-kicker')).toBe(false)
  expect(html).toMatch(/body-card-yellow/)
  expect(html).toMatch(/body-card-figure/)
  expect(html).toMatch(/body-card-paragraph/)
  expect(html.includes('body-block-heading')).toBe(false)
})

test('每个格子带编辑锚点，方便预览点回来', () => {
  const html = htmlOf([
    { type: 'paragraph', text: '甲。' },
    { type: 'term', name: '同步返回', text: '付款页把用户送回应用。' },
    { type: 'compare', rows: [{ left: '当场能说', right: '事后再补' }] },
  ])
  expect(html).toMatch(/data-edit="0"/)
  expect(html).toMatch(/data-edit="1.name"/)
  expect(html).toMatch(/data-edit="1.text"/)
  expect(html).toMatch(/data-edit="2.r0l"/)
  expect(html).toMatch(/data-edit="2.r0r"/)
  expect(htmlOf([{ type: 'paragraph', text: '上了线。' }])).toMatch(/data-edit="0"/)
  const withFig = htmlOf([
    { type: 'paragraph', text: '上了线。' },
    { type: 'figure', file: 'a.jpg', title: '', script: '', caption: '摊开手机。' },
  ])
  expect(withFig).toMatch(/data-edit="0"/)
  expect(withFig).toMatch(/data-edit="1"/)
  expect(withFig).toMatch(/data-edit="1.caption"/)
})

test('未锁定时任何正文块都显示删除按钮', () => {
  const html = htmlOf([
    { type: 'paragraph', text: '第一段。' },
    { type: 'heading', text: '先听完' },
    { type: 'paragraph', text: '甲。' },
    { type: 'figure', file: 'a.jpg', title: '', script: '', caption: '' },
    { type: 'paragraph', text: '先确认。', theme: '黄砖', cost: '人回来不等于买成。' },
    { type: 'section', no: '1', title: '这一章' },
  ])
  expect((html.match(/body-more h-6/g) ?? []).length).toBe(7)
  expect(html).toMatch(/>插入</)
  expect(html.includes('body-convert')).toBe(false)
  expect(html.includes('body-theme')).toBe(false)
  expect(html).toMatch(/aria-label="更多"/)
  const fields = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../web/src/pages/ArticleBodyFields.tsx'), 'utf8')
  expect(fields).toMatch(/Menu\.SubmenuRoot/)
  expect(fields).toMatch(/body-convert/)
  expect(fields).toMatch(/body-theme/)
  expect(html.includes('body-block-actions')).toBe(false)
  const figureOnly = htmlOf([{ type: 'figure', file: 'a.jpg', title: '', script: '', caption: '' }])
  expect(figureOnly.includes('更换')).toBe(false)
  expect(figureOnly).toMatch(/aria-label="更多"/)
  const labels = BODY_INSERT_OPTIONS.map((row) => row.label)
  expect(labels).toContain(LAYOUT_LABEL.section)
  expect(labels).toContain(LAYOUT_LABEL.paragraph)
  expect(labels).toContain(LAYOUT_LABEL.heading)
  expect(labels).toContain(LAYOUT_LABEL.term)
  expect(labels).toContain(LAYOUT_LABEL.steps)
  expect(labels).toContain(LAYOUT_LABEL.quote)
  expect(labels).toContain(LAYOUT_LABEL.compare)
  expect(labels).not.toContain('场景')
  expect(labels).not.toContain('分割线')
  expect(labels).not.toContain('黑砖')
  expect(labels).not.toContain('黄砖')
  expect(labels).not.toContain('灰砖')
  expect(labels).toContain('配图')
  const locked = htmlOf([{ type: 'paragraph', text: '甲。' }], true)
  expect(locked.includes('aria-label="更多"')).toBe(false)
  expect(locked.includes('body-insert')).toBe(false)
})

function moveMarks(html: string): { label: string; disabled: boolean }[] {
  return [...html.matchAll(/<button\b([^>]*?)>/g)]
    .map((match) => match[1] ?? '')
    .filter((attrs) => /aria-label="(上移|下移)"/.test(attrs))
    .map((attrs) => ({
      label: /aria-label="(上移|下移)"/.exec(attrs)?.[1] ?? '',
      disabled: /(?:^|\s)disabled(?:=|\s|>|$)/.test(attrs),
    }));
}

test('上移下移放在卡片右侧，段落、步骤和配图各自成卡，步骤的几条不单独移动', () => {
  const one = htmlOf([{ type: 'paragraph', text: '甲。' }])
  expect(moveMarks(one)).toEqual([
    { label: '上移', disabled: true },
    { label: '下移', disabled: true },
  ])
  const nameAt = one.indexOf('class="body-card-name"')
  const actionsAt = one.indexOf('body-card-actions')
  const blockAt = one.indexOf('class="body-block"')
  expect(nameAt).toBeGreaterThan(-1)
  expect(actionsAt).toBeGreaterThan(nameAt)
  expect(blockAt).toBeGreaterThan(actionsAt)
  const nameHtml = one.slice(nameAt, actionsAt)
  expect(nameHtml).not.toContain('aria-label="上移"')
  expect(nameHtml).not.toContain('aria-label="下移"')
  expect(nameHtml).not.toContain('body-insert')
  const actionsHtml = one.slice(actionsAt, blockAt)
  expect(actionsHtml.indexOf('body-insert')).toBeGreaterThan(-1)
  expect(actionsHtml.indexOf('body-insert')).toBeLessThan(actionsHtml.indexOf('aria-label="上移"'))
  expect(actionsHtml.indexOf('aria-label="上移"')).toBeLessThan(actionsHtml.indexOf('aria-label="下移"'))
  expect(actionsHtml.indexOf('aria-label="下移"')).toBeLessThan(actionsHtml.indexOf('body-more'))
  expect(actionsHtml.includes('body-convert')).toBe(false)
  expect(actionsHtml.includes('body-theme')).toBe(false)
  expect(actionsHtml).toContain('aria-label="更多"')

  const grouped = htmlOf([
    { type: 'paragraph', text: '甲。' },
    { type: 'paragraph', text: '乙。' },
    { type: 'steps', items: ['听完', '再开口'] },
    { type: 'figure', file: 'a.jpg', title: '', script: '', caption: '' },
  ])
  expect(cardNameCount(grouped, LAYOUT_LABEL.paragraph)).toBe(2)
  expect(cardNameCount(grouped, LAYOUT_LABEL.steps)).toBe(1)
  expect(cardNameCount(grouped, LAYOUT_LABEL.figure)).toBe(1)
  expect(moveMarks(grouped)).toEqual([
    { label: '上移', disabled: true },
    { label: '下移', disabled: false },
    { label: '上移', disabled: false },
    { label: '下移', disabled: false },
    { label: '上移', disabled: false },
    { label: '下移', disabled: false },
    { label: '上移', disabled: false },
    { label: '下移', disabled: true },
  ])
  expect((grouped.match(/body-more h-6/g) ?? []).length).toBe(5)

  const sections = htmlOf([
    { type: 'section', no: '01', title: '先写代价' },
    { type: 'section', no: '02', title: '再写机制' },
  ])
  expect(cardNameCount(sections, LAYOUT_LABEL.section)).toBe(2)
  expect(sections.split(`class="body-card-style">${BRICK_LABEL.black}<`).length - 1).toBe(2)
  expect((sections.match(/aria-label="上移"/g) ?? []).length).toBe(2)

  const compound = htmlOf([
    { type: 'paragraph', text: '一。' },
    { type: 'paragraph', text: '二。' },
    { type: 'paragraph', text: '先确认。', theme: '黄砖', cost: '人回来不等于买成。' },
    { type: 'steps', items: ['听完', '再开口'] },
  ])
  expect((compound.match(/aria-label="上移"/g) ?? []).length).toBe(4)
  expect((compound.match(/body-more h-6/g) ?? []).length).toBe(6)

  const locked = htmlOf([{ type: 'paragraph', text: '甲。' }], true)
  expect(locked.includes('上移')).toBe(false)
  expect(locked.includes('下移')).toBe(false)
  const empty = htmlOf([])
  expect(empty.includes('上移')).toBe(false)
})

test('空正文未锁定时可插入，锁定时不显示工具', () => {
  const editable = htmlOf([])
  expect(editable).toMatch(/body-insert/)
  expect(editable.includes('aria-label="更多"')).toBe(false)

  const locked = htmlOf([], true)
  expect(locked.includes('body-insert')).toBe(false)
  expect(locked.includes('aria-label="更多"')).toBe(false)
})

test('步骤各条用和段落同一套插入删除', () => {
  const one = htmlOf([{ type: 'steps', items: ['听完'] }])
  expect((one.match(/aria-label="更多"/g) ?? []).length).toBe(1)
  const two = htmlOf([{ type: 'steps', items: ['听完', '再开口'] }])
  expect((two.match(/aria-label="更多"/g) ?? []).length).toBe(2)
  expect((two.match(/class="body-block(?: |")/g) ?? []).length).toBe(2)
  expect(cardNameCount(two, LAYOUT_LABEL.steps)).toBe(1)
})

test('连续段落各自成卡，各自能删', () => {
  const one = htmlOf([{ type: 'paragraph', text: '上了线。' }])
  expect((one.match(/aria-label="更多"/g) ?? []).length).toBe(1)
  const two = htmlOf([
    { type: 'paragraph', text: '一。' },
    { type: 'paragraph', text: '二。' },
  ])
  expect((two.match(/aria-label="更多"/g) ?? []).length).toBe(2)
  expect(cardNameCount(two, LAYOUT_LABEL.paragraph)).toBe(2)
  expect((two.match(/aria-label="上移"/g) ?? []).length).toBe(2)
  const locked = htmlOf(
    [
      { type: 'paragraph', text: '一。' },
      { type: 'paragraph', text: '二。' },
    ],
    true,
  )
  expect(locked.includes('aria-label="更多"')).toBe(false)
})

test('黄砖和名词各格用同一套插入删除', () => {
  const yellow = htmlOf([{ type: 'paragraph', text: '先确认。', theme: '黄砖', cost: '人回来不等于买成。' }])
  expect((yellow.match(/aria-label="更多"/g) ?? []).length).toBe(2)
  expect((yellow.match(/class="body-block(?: |")/g) ?? []).length).toBe(2)
  expect(cardNameCount(yellow, LAYOUT_LABEL.paragraph)).toBe(1)
  expect(yellow.split(`class="body-card-style">${BRICK_LABEL.yellow}<`).length - 1).toBe(1)
  expect(yellow).toMatch(/body-card-yellow/)
  const gray = htmlOf([{ type: 'term', name: '同步返回', text: '付款页把人送回来。' }])
  expect((gray.match(/aria-label="更多"/g) ?? []).length).toBe(2)
  expect(cardNameCount(gray, LAYOUT_LABEL.term)).toBe(1)
  expect(gray.split(`class="body-card-style">${BRICK_LABEL.gray}<`).length - 1).toBe(1)
  const terms = htmlOf([
    { type: 'term', name: '订单', text: '写在服务器上。' },
    { type: 'term', name: '履约', text: '把权益写进应用。' },
  ])
  expect(cardNameCount(terms, LAYOUT_LABEL.term)).toBe(2)
  expect(terms.split(`class="body-card-style">${BRICK_LABEL.gray}<`).length - 1).toBe(2)
  expect((terms.match(/aria-label="上移"/g) ?? []).length).toBe(2)
  const locked = htmlOf([{ type: 'paragraph', text: '先确认。', theme: '黄砖', cost: '人回来不等于买成。' }], true)
  expect(locked.includes('aria-label="更多"')).toBe(false)
})

test('次格（释义、代价）的删除置灰，主格删除保持可用', () => {
  const cases: [string, Block][] = [
    ['名词释义', { type: 'term', name: '同步返回', text: '付款页把人送回来。' }],
    ['黄砖代价', { type: 'paragraph', text: '先确认。', theme: '黄砖', cost: '人回来不等于买成。' }],
  ]
  for (const [name, block] of cases) {
    const html = htmlOf([block])
    expect((html.match(/aria-label="更多"/g) ?? []).length, name).toBe(2)
  }
})

test('连续空段落的后格才写占位', () => {
  const one = htmlOf([{ type: 'paragraph', text: '' }])
  expect(one.includes('placeholder="段落"')).toBe(false)
  const two = htmlOf([
    { type: 'paragraph', text: '' },
    { type: 'paragraph', text: '' },
  ])
  expect((two.match(/placeholder="段落"/g) ?? []).length).toBe(1)
  expect(two.includes('placeholder="步骤"')).toBe(false)
})

test('配图后再标段落，黄砖写在页边第二行', () => {
  const html = htmlOf([
    { type: 'paragraph', text: '一。' },
    { type: 'figure', file: 'a.jpg', title: '', script: '', caption: '' },
    { type: 'paragraph', text: '先确认。', theme: '黄砖', cost: '人回来不等于买成。' },
  ])
  expect(cardNameCount(html, LAYOUT_LABEL.paragraph)).toBe(2)
  expect(cardNameCount(html, LAYOUT_LABEL.figure)).toBe(1)
  expect(html).toMatch(/body-card-yellow/)
  expect(html.split(`class="body-duty">${ROLE_LABEL.scene}<`).length - 1).toBe(0)
  expect(html.split(`class="body-card-style">${BRICK_LABEL.yellow}<`).length - 1).toBe(1)
})

test('开篇按段落显示，页边不写场景', () => {
  const html = htmlOf([{ type: 'paragraph', text: '上了线。' }])
  expect(html.includes('body-kicker')).toBe(false)
  expect(html.split(`class="body-duty">${ROLE_LABEL.scene}<`).length - 1).toBe(0)
  expect(html.includes(ROLE_LABEL.scene)).toBe(false)
  expect(cardNameCount(html, LAYOUT_LABEL.paragraph)).toBe(1)
  expect(chromeCount(html, LAYOUT_LABEL.paragraph)).toBe(0)
})

test('正文格把邻段交给生成', () => {
  const src = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../web/src/pages/ArticleBodyFields.tsx'), 'utf8')
  expect(src).toMatch(/neighborHits\(hits, anchor\)/)
  expect(src).toMatch(/writeFieldName/)
  expect(
    readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../web/src/editor/FieldCard.tsx'), 'utf8')
  ).toMatch(/body-field/)
  expect(src.includes('body-write')).toBe(false)
  expect(src.includes("mark.duty ?? mark.layout ?? '正文'")).toBe(false)
})

test('空配图用图示占位，空的图题、图注和画面说明收成添加按钮', () => {
  const empty = htmlOf([{ type: 'figure', file: '', title: '', script: '', caption: '' }])
  const frame = empty.indexOf('body-figure-frame')
  const title = empty.indexOf('＋图题')
  const caption = empty.indexOf('＋图注')
  const script = empty.indexOf('＋画面说明')
  expect(frame).toBeGreaterThan(-1)
  expect(frame).toBeLessThan(title)
  expect(title).toBeLessThan(caption)
  expect(caption).toBeLessThan(script)
  expect(empty).toMatch(/class="body-figure-frame"[^>]*>[\s\S]*?<svg/)
  expect(empty.includes('aria-label="图像标题"')).toBe(false)
  const filled = htmlOf([{ type: 'figure', file: 'a.jpg', title: '摊开的手机', script: '画面里是摊开的手机。', caption: '图注' }])
  expect(filled.includes('body-figure-frame')).toBe(false)
  expect(filled.indexOf('<img')).toBeLessThan(filled.indexOf('aria-label="图像标题"'))
  expect(filled).toMatch(/class="field-note"/)
})

test('未锁定主格带拖拽把手与「更换」，锁定与语义块没有', () => {
  const html = htmlOf([{ type: 'paragraph', text: '甲。' }])
  expect(html).toMatch(/aria-label="拖动排序"/)
  expect(html).toMatch(/aria-label="更多"/)
  expect(html.includes('aria-label="更换模块"')).toBe(false)
  const src = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../web/src/pages/ArticleBodyFields.tsx'), 'utf8')
  expect(src).toMatch(/slotAt === 0 && convertibleText\(block\) != null/)

  // 每块只在第一格提供「更换」。名单在「更多」打开后才挂上，静态标记里两格都有「更多」。
  const term = htmlOf([{ type: 'term', name: '名词', text: '释义' }])
  expect((term.match(/aria-label="更多"/g) ?? []).length).toBe(2)
  expect(term.includes('aria-label="更换模块"')).toBe(false)

  const locked = htmlOf([{ type: 'paragraph', text: '甲。' }], true)
  expect(locked.includes('拖动排序')).toBe(false)
  expect(locked.includes('aria-label="更多"')).toBe(false)
})

test('检查问题内联到卡片：命中锚点的格子有建议卡', () => {
  const html = renderToStaticMarkup(
    createElement(
      LocaleProvider,
      null,
      createElement(
      TooltipProvider,
      null,
      createElement(ArticleBodyFields, {
        articleId: '01',
        blocks: [
          { type: 'paragraph', text: '甲。' },
          { type: 'paragraph', text: '乙。' },
        ],
        locked: false,
        copyEnabled: true,
        issues: [{ anchor: '1', message: '这句话太长，先收短。' }],
        onChange: () => {},
        onSeek: () => {},
        onZoom: () => {},
        onCopyImage: async () => 'copied' as const,
        onCommit: () => {},
        onJump: () => {},
        savedAnchor: '',
      }),
      ),
    ),
  )
  expect((html.match(/class="body-issue"/g) ?? []).length).toBe(1)
  expect(html).toContain('这句话太长，先收短。')
  const clean = renderToStaticMarkup(
    createElement(
      LocaleProvider,
      null,
      createElement(
      TooltipProvider,
      null,
      createElement(ArticleBodyFields, {
        articleId: '01',
        blocks: [{ type: 'paragraph', text: '甲。' }],
        locked: false,
        copyEnabled: true,
        onChange: () => {},
        onSeek: () => {},
        onZoom: () => {},
        onCopyImage: async () => 'copied' as const,
        onCommit: () => {},
        savedAnchor: '',
      }),
      ),
    ),
  )
  expect(clean.includes('body-issue')).toBe(false)
})
