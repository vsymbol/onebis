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
import { FieldCard } from '../../web/src/editor/FieldCard.tsx'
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
          onChange: () => {},
          onSeek: () => {},
          onZoom: () => {},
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
  // 名条 = 可选拖拽把手 + 文字标 span
  const re = new RegExp(`class="body-card-name">(?:<span class="body-tools">[\\s\\S]*?</span>)?<span class="body-card-name-line"><span>${label}</span>`)
  return (html.match(new RegExp(re, 'g')) ?? []).length
}

test('字段控件统一走 FieldCard 槽位，不靠控件类名白名单撑满', () => {
  const html = renderToStaticMarkup(
    createElement(
      LocaleProvider,
      null,
      createElement(FieldCard, {
        prefix: createElement('span', { className: 'body-index' }, '1'),
        children: createElement('input', { className: 'ship-input', defaultValue: '甲' }),
      }),
    ),
  )
  expect(html).toMatch(/<div class="body-field-main"><span class="body-index">1<\/span><div class="body-field-slot"><input class="ship-input"/)
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../web/src')
  const css = readFileSync(path.join(root, 'styles/components.css'), 'utf8')
  expect(css).toMatch(/\.body-field-slot\s*\{[^}]*flex:\s*1 1 0;/)
  expect(css).not.toMatch(/\.body-field-main\s*>\s*:is\(/)
  expect(css.includes('cover-image-field')).toBe(false)
})

test('字段更新令牌渲染更新提示覆盖层', () => {
  const render = (updated?: number) => renderToStaticMarkup(
    createElement(
      LocaleProvider,
      null,
      createElement(BodyCard, { name: '正文', tone: 'paragraph', updated, children: '格子' }),
    ),
  )
  expect(render(3)).toContain('class="body-card-updated"')
  expect(render()).not.toContain('body-card-updated')
})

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
  const css = readFileSync(path.join(root, 'styles/components.css'), 'utf8')
  expect(css).toMatch(/\.body-card-name-line\s*\{[^}]*position:\s*relative;/)
  expect(css).toMatch(/\.body-card-lock\s*\{[^}]*position:\s*absolute;[^}]*right:\s*calc\(100% \+ --spacing\(0\.5\)\);/)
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
    { type: 'figure', file: 'a.jpg', script: '', caption: '对方面前摊开手机。' },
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
  expect(html).toMatch(/aria-label="版式"/)
  expect(html.includes('aria-label="更多"')).toBe(false)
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
    { type: 'figure', file: 'a.jpg', script: '', caption: '摊开手机。' },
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
    { type: 'figure', file: 'a.jpg', script: '', caption: '' },
    { type: 'paragraph', text: '先确认。', theme: '黄砖', cost: '人回来不等于买成。' },
    { type: 'section', no: '1', title: '这一章' },
  ])
  expect((html.match(/body-remove h-6/g) ?? []).length).toBe(7)
  expect((html.match(/body-convert h-6/g) ?? []).length).toBe(6)
  expect((html.match(/body-theme h-6/g) ?? []).length).toBe(4)
  expect((html.match(/image-actions-remove/g) ?? []).length).toBe(1)
  expect(html.includes('body-more')).toBe(false)
  expect(html).not.toMatch(/>插入</)
  expect(html).not.toMatch(/>更多</)
  expect(html).toMatch(/aria-label="在后面插入"/)
  for (const label of ['上移', '下移', '更换类型', '版式', '复制图', '删除']) {
    const button = html.match(new RegExp(`<button[^>]*aria-label="${label}"[^>]*>[\\s\\S]*?</button>`))?.[0] ?? ''
    expect(button, `${label}按钮应带图标`).toContain('<svg')
    expect(button.replace(/<svg[\s\S]*?<\/svg>/g, '').replace(/<[^>]+>/g, '').trim(), `${label}按钮不应带可见文字`).toBe('')
  }
  expect(html).toMatch(/aria-label="更换类型"/)
  expect(html).toMatch(/aria-label="版式"/)
  expect(html).toMatch(/aria-label="复制图"/)
  expect(html.includes('aria-label="更多"')).toBe(false)
  const fields = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../web/src/pages/ArticleBodyFields.tsx'), 'utf8')
  expect(fields).not.toContain('Menu.SubmenuRoot')
  expect(fields).toMatch(/body-convert/)
  expect(fields).toMatch(/body-theme/)
  expect(fields).toMatch(/ImageField/)
  expect(fields).toMatch(/copyArticleFigure/)
  expect(fields).not.toMatch(/body-more/)
  expect(fields.includes('body-list-remove')).toBe(false)
  expect(html.includes('body-block-actions')).toBe(false)
  const figureOnly = htmlOf([{ type: 'figure', file: 'a.jpg', script: '', caption: '' }])
  expect(figureOnly.includes('更换')).toBe(false)
  expect(figureOnly).toMatch(/aria-label="复制图"/)
  expect(figureOnly.includes('aria-label="更多"')).toBe(false)
  const labels = BODY_INSERT_OPTIONS.map((row) => row.label)
  expect(labels).toContain(LAYOUT_LABEL.section)
  expect(labels).toContain(LAYOUT_LABEL.paragraph)
  expect(labels).toContain(LAYOUT_LABEL.heading)
  expect(labels).toContain(LAYOUT_LABEL.term)
  expect(labels).toContain(LAYOUT_LABEL.steps)
  expect(labels).toContain(LAYOUT_LABEL.quote)
  expect(labels).toContain(LAYOUT_LABEL.compare)
  expect(labels).not.toContain('场景')
  expect(labels).toContain(LAYOUT_LABEL.divider)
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
  expect(actionsHtml.indexOf('aria-label="下移"')).toBeLessThan(actionsHtml.indexOf('body-convert'))
  expect(actionsHtml.indexOf('body-convert')).toBeLessThan(actionsHtml.indexOf('body-theme'))
  expect(actionsHtml.indexOf('body-theme')).toBeLessThan(actionsHtml.indexOf('body-remove'))
  expect(actionsHtml.includes('body-more')).toBe(false)
  expect(actionsHtml).toContain('aria-label="更换类型"')
  expect(actionsHtml).toContain('aria-label="版式"')
  expect(actionsHtml).not.toContain('aria-label="更多"')
  expect(actionsHtml).toContain('aria-label="删除"')

  const grouped = htmlOf([
    { type: 'paragraph', text: '甲。' },
    { type: 'paragraph', text: '乙。' },
    { type: 'steps', items: ['听完', '再开口'] },
    { type: 'figure', file: 'a.jpg', script: '', caption: '' },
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
    { label: '下移', disabled: false },
    { label: '上移', disabled: false },
    { label: '下移', disabled: true },
  ])
  expect((grouped.match(/body-theme h-6/g) ?? []).length).toBe(2)
  expect((grouped.match(/image-actions-remove/g) ?? []).length).toBe(1)
  expect(grouped.includes('body-more')).toBe(false)
  expect((grouped.match(/body-convert h-6/g) ?? []).length).toBe(4)
  expect((grouped.match(/body-remove h-6/g) ?? []).length).toBe(5)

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
  expect((compound.match(/aria-label="上移"/g) ?? []).length).toBe(6)
  expect((compound.match(/body-theme h-6/g) ?? []).length).toBe(4)
  expect(compound.includes('body-more')).toBe(false)
  expect((compound.match(/body-convert h-6/g) ?? []).length).toBe(6)
  expect((compound.match(/body-remove h-6/g) ?? []).length).toBe(6)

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
  expect((one.match(/aria-label="更换类型"/g) ?? []).length).toBe(1)
  expect((one.match(/aria-label="删除"/g) ?? []).length).toBe(1)
  expect(one.includes('aria-label="更多"')).toBe(false)
  const two = htmlOf([{ type: 'steps', items: ['听完', '再开口'] }])
  expect((two.match(/aria-label="更换类型"/g) ?? []).length).toBe(2)
  expect((two.match(/aria-label="删除"/g) ?? []).length).toBe(2)
  expect(two.includes('aria-label="更多"')).toBe(false)
  expect((two.match(/class="body-block(?: |")/g) ?? []).length).toBe(2)
  expect(cardNameCount(two, LAYOUT_LABEL.steps)).toBe(1)
})

test('连续段落各自成卡，各自能删', () => {
  const one = htmlOf([{ type: 'paragraph', text: '上了线。' }])
  expect((one.match(/aria-label="版式"/g) ?? []).length).toBe(1)
  expect(one.includes('aria-label="更多"')).toBe(false)
  expect((one.match(/aria-label="删除"/g) ?? []).length).toBe(1)
  const two = htmlOf([
    { type: 'paragraph', text: '一。' },
    { type: 'paragraph', text: '二。' },
  ])
  expect((two.match(/aria-label="版式"/g) ?? []).length).toBe(2)
  expect(two.includes('aria-label="更多"')).toBe(false)
  expect((two.match(/aria-label="更换类型"/g) ?? []).length).toBe(2)
  expect((two.match(/aria-label="删除"/g) ?? []).length).toBe(2)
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
  expect(locked.includes('aria-label="删除"')).toBe(false)
})

test('黄砖和名词各格用同一套插入删除', () => {
  const yellow = htmlOf([{ type: 'paragraph', text: '先确认。', theme: '黄砖', cost: '人回来不等于买成。' }])
  expect((yellow.match(/aria-label="版式"/g) ?? []).length).toBe(2)
  expect(yellow.includes('aria-label="更多"')).toBe(false)
  expect((yellow.match(/aria-label="更换类型"/g) ?? []).length).toBe(2)
  expect((yellow.match(/aria-label="删除"/g) ?? []).length).toBe(2)
  expect((yellow.match(/class="body-block(?: |")/g) ?? []).length).toBe(2)
  expect(cardNameCount(yellow, LAYOUT_LABEL.paragraph)).toBe(1)
  expect(yellow.split(`class="body-card-style">${BRICK_LABEL.yellow}<`).length - 1).toBe(1)
  expect(yellow).toMatch(/body-card-yellow/)
  const gray = htmlOf([{ type: 'term', name: '同步返回', text: '付款页把人送回来。' }])
  expect((gray.match(/aria-label="更换类型"/g) ?? []).length).toBe(2)
  expect((gray.match(/aria-label="删除"/g) ?? []).length).toBe(2)
  expect(gray.includes('aria-label="更多"')).toBe(false)
  expect(gray.includes('aria-label="版式"')).toBe(false)
  expect(cardNameCount(gray, LAYOUT_LABEL.term)).toBe(1)
  expect(gray.split(`class="body-card-style">${BRICK_LABEL.gray}<`).length - 1).toBe(1)
  const terms = htmlOf([
    { type: 'term', name: '订单', text: '写在服务器上。' },
    { type: 'term', name: '履约', text: '把权益写进应用。' },
  ])
  expect(cardNameCount(terms, LAYOUT_LABEL.term)).toBe(2)
  expect(terms.split(`class="body-card-style">${BRICK_LABEL.gray}<`).length - 1).toBe(2)
  expect((terms.match(/aria-label="上移"/g) ?? []).length).toBe(4)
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
    const marks = [...html.matchAll(/<button\b([^>]*?)>/g)]
      .map((match) => match[1] ?? '')
      .filter((attrs) => /aria-label="删除"/.test(attrs))
      .map((attrs) => /(?:^|\s)disabled(?:=|\s|>|$)/.test(attrs))
    expect(marks, name).toEqual([false, true])
  }
  const src = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../web/src/pages/ArticleBodyFields.tsx'), 'utf8')
  expect(src).toMatch(/tip=\{removeHint \?\? copy\.delete\}/)
  expect(src).toMatch(/disabled=\{removeHint != null\}/)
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
    { type: 'figure', file: 'a.jpg', script: '', caption: '' },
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

test('空配图用图示占位，成稿组只剩图注，卡尾单行收生图说明', () => {
  const empty = htmlOf([{ type: 'figure', file: '', script: '', caption: '' }])
  const frame = empty.indexOf('body-figure-frame')
  const caption = empty.indexOf('class="body-col">图注')
  const script = empty.indexOf('class="body-col">生图说明')
  expect(frame).toBeGreaterThan(-1)
  expect(frame).toBeLessThan(caption)
  expect(caption).toBeLessThan(script)
  expect(empty).toMatch(/class="[^"]*body-figure-frame[^"]*"[^>]*>[\s\S]*?<svg/)
  expect(empty.includes('aria-label="图注"')).toBe(false)
  expect(empty.includes('配图名')).toBe(false)
  expect(empty.includes('备注')).toBe(false)
  expect(empty.includes('不进正文')).toBe(false)
  expect(empty.includes('body-figure-note-head')).toBe(false)
  expect(empty.includes('body-figure-tree')).toBe(false)
  expect(empty.includes('body-figure-node')).toBe(false)
  expect(empty.includes('field-chevron')).toBe(false)
  // 图注与生图说明都保留字段名，空值加号统一留在值列。
  expect(empty.split('＋ 添加').length - 1).toBe(2)
  expect(empty).toMatch(/class="image-note body-figure-note"><button type="button" class="field-row" data-edit="0\.script" aria-expanded="false"/)
  const filled = htmlOf([{ type: 'figure', file: 'a.jpg', script: '画面里是摊开的手机。', caption: '图注' }])
  expect(filled.includes('body-figure-frame')).toBe(false)
  expect(filled.includes('is-title')).toBe(false)
  expect(filled.includes('配图名')).toBe(false)
  expect(filled.includes('备注')).toBe(false)
  expect(filled.includes('不进正文')).toBe(false)
  expect(filled.includes('＋ 添加')).toBe(false)
  expect(filled.indexOf('<img')).toBeLessThan(filled.indexOf('class="body-col">图注'))
  expect(filled.indexOf('class="body-col">图注')).toBeLessThan(filled.indexOf('class="body-col">生图说明'))
  for (const label of ['替换图片', '在文件管理器中显示', '复制图', '删除图片']) {
    expect(filled).toContain(`aria-label="${label}"`)
  }
  expect(filled).toMatch(/class="dock-actions image-actions"/)
  expect(filled).toMatch(/class="icon-btn image-actions-remove"/)
  expect(filled).toMatch(
    /class="image-note body-figure-note"><button type="button" class="field-row"[^>]*><span class="body-col">生图说明<\/span><span class="field-row-value">1 行<\/span>/,
  )
})

test('未锁定主格带拖拽把手与直接的「更换」「版式」「删除」，锁定与语义块没有', () => {
  const html = htmlOf([{ type: 'paragraph', text: '甲。' }])
  expect(html).toMatch(/aria-label="拖动排序"/)
  expect(html).toMatch(/aria-label="版式"/)
  expect(html).toMatch(/aria-label="更换类型"/)
  expect(html).toMatch(/aria-label="删除"/)
  expect(html.includes('aria-label="更多"')).toBe(false)
  const src = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../../web/src/pages/ArticleBodyFields.tsx'), 'utf8')
  expect(src).toMatch(/!locked && convertibleText\(block\) != null/)
  // 更换类型列出全部文字模块，当前类型带勾，不再把当前类型从菜单里删掉。
  expect(src).toMatch(/BODY_CONVERT_OPTIONS\.map/)
  expect(src).toMatch(/selected=\{row\.type === convert\.current\}/)
  expect(src.includes('row.type !== convert.current')).toBe(false)
  // 扩展能力按块类型提供：版式只给段落，不再传一个永远为假的 yellow 开关。
  expect(src).toMatch(/const theme =\s*block\.type === 'paragraph'/)
  expect(src.includes('theme?.yellow')).toBe(false)

  // 同一张卡的两行都直接露出「更换」「版式」和「删除」，不再收进「更多」。
  const term = htmlOf([{ type: 'term', name: '名词', text: '释义' }])
  expect((term.match(/aria-label="更换类型"/g) ?? []).length).toBe(2)
  expect((term.match(/aria-label="删除"/g) ?? []).length).toBe(2)
  expect(term.includes('aria-label="更多"')).toBe(false)
  expect(term.includes('aria-label="版式"')).toBe(false)

  const locked = htmlOf([{ type: 'paragraph', text: '甲。' }], true)
  expect(locked.includes('拖动排序')).toBe(false)
  expect(locked.includes('aria-label="更多"')).toBe(false)
  expect(locked.includes('aria-label="更换类型"')).toBe(false)
  expect(locked.includes('aria-label="删除"')).toBe(false)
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
        issues: [{ anchor: '1', message: '这句话太长，先收短。' }],
        onChange: () => {},
        onSeek: () => {},
        onZoom: () => {},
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
        onChange: () => {},
        onSeek: () => {},
        onZoom: () => {},
        onCommit: () => {},
        savedAnchor: '',
      }),
      ),
    ),
  )
  expect(clean.includes('body-issue')).toBe(false)
})
