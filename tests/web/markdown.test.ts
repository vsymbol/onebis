import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, expect } from 'vitest'
import { markdownH2Pages, markdownH2Sections, markdownSectionText } from '../../src/core/markdownDoc.ts'
import { PLATFORM_MATERIALS } from '../../src/core/platformMaterials/index.ts'
import { Markdown } from '../../web/src/components/MdRead.tsx'

function html(text: string): string {
  return renderToStaticMarkup(createElement(Markdown, { text }))
}

test('二级标题的 id 与阅读器一致，重复标题按出现顺序区分', () => {
  const source = '# 概述\n\n## 一、作者流程\n\n### 概述\n\n## 概述\n\n正文'
  const sections = markdownH2Sections(source)
  const rendered = html(source)
  expect(sections.map((section) => section.title)).toEqual(['一、作者流程', '概述'])
  expect(sections[0]?.id).not.toBe(sections[1]?.id)
  for (const section of sections) expect(rendered).toContain(`id="${section.id}"`)
})

test('围栏里的标题不进入目录', () => {
  expect(markdownH2Sections('```\n## 不是标题\n```\n')).toEqual([])
})

test('只有 http 与 https 链接可以点开', () => {
  const rendered = html('[技能](./skills/a.md)\n\n[站点](https://example.com/a)\n\n[脚本](javascript:alert(1))')
  expect(rendered).not.toContain('href="./skills/a.md"')
  expect(rendered).not.toContain('javascript:')
  expect(rendered).toContain('>技能<')
  expect(rendered).toContain('href="https://example.com/a"')
  expect(rendered).toContain('rel="noreferrer"')
  expect(rendered).toContain('target="_blank"')
})

test('表格按 GFM 渲染', () => {
  expect(html('| 甲 | 乙 |\n| --- | --- |\n| 1 | 2 |\n')).toContain('<th>甲</th>')
})

test('行内与行间公式按 KaTeX 渲染', () => {
  const rendered = html('行内 $E=mc^2$ 与\n\n$$\n\\frac{a}{b}\n$$')
  expect(rendered).toContain('class="katex"')
  expect(rendered).toContain('class="katex-display"')
  expect(html('代码 `$E=mc^2$`')).not.toContain('class="katex"')
})

test('按二级标题切原文，空节略过', () => {
  const pages = markdownH2Pages('# 计划\n\n引言\n\n## 甲\n\n甲文\n\n## 空\n\n## 乙\n\n乙文\n')
  expect(pages.title).toBe('计划')
  expect(pages.preface).toContain('引言')
  expect(pages.sections.map((section) => section.title)).toEqual(['甲', '乙'])
  expect(pages.sections[0]?.body).toContain('甲文')
  expect(pages.sections[0]?.body.includes('## 甲')).toBe(false)
})

test('二级标题下的原文保留列表编号', () => {
  expect(markdownSectionText('# t\n\n## 读者问题\n\n1. 甲\n2. 乙\n\n## 下\n', '读者问题')).toBe('1. 甲 2. 乙')
})

test('脚注引用保留锚点与计数属性，页面可跳转', () => {
  const rendered = html('正文[^1] 再引[^1]\n\n[^1]: [来源](https://example.com/source)')
  expect(rendered).toContain('data-footnote-ref="true"')
  expect(rendered).toContain('id="user-content-fnref-1"')
  expect(rendered).toContain('href="#user-content-fn-1"')
  expect(rendered).toContain('data-footnote-backref=""')
  expect(rendered).toContain('href="https://example.com/source"')
  expect(rendered).toContain('target="_blank"')
})

test('十六个平台的定位与规则脚注全部渲染，不残留脚注标记', () => {
  for (const [line, material] of Object.entries(PLATFORM_MATERIALS)) {
    for (const text of [material.positioning, material.rules]) {
      const rendered = html(text)
      expect(rendered, line).not.toContain('[^')
      expect(rendered, line).toContain('data-footnotes="true"')
      expect(rendered, line).toContain('data-footnote-ref="true"')
    }
  }
})
