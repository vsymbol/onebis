// @vitest-environment node
import { readFileSync } from 'node:fs'
import { test, expect } from 'vitest';
import type { Block } from '../../src/core/blocks.ts'
import {
  describeSaved,
  outboxFile,
  filmFile,
  LAYOUT_LABEL,
  ROLE_LABEL,
  HEAD_LOCK_REASON,
  bodyFieldMarks,
  pageLoading,
  pageUnavailable,
  savePhase,
  savePhaseClass,
  savePhaseText,
  saveStatusTitle,
  saveToastText,
  collectionChannel,
  pathChannel,
  previewChrome,
  previewHost,
  calendarDay,
  statusBadgeClass,
  statusPickerClass,
} from '../../web/src/lib/labels.ts'

test('已保存说明带块名和摘句', () => {
  const blocks: Block[] = [{ type: 'paragraph', text: '用户确认要购买这一项。' }]
  expect(describeSaved(blocks, '0')).toBe('段落“用户确认要购买这一项。”')
})

test('没有锚点时只说正文', () => {
  const blocks: Block[] = [{ type: 'paragraph', text: '用户确认要购买这一项。' }]
  expect(describeSaved(blocks, '')).toBe('正文')
})

test('开篇段落和配图分开说', () => {
  const blocks: Block[] = [
    { type: 'paragraph', text: '上了线。' },
    { type: 'figure', file: 'a.jpg', title: '摊开的手机', script: '', caption: '对方面前摊开手机。' },
  ]
  expect(describeSaved(blocks, '0')).toBe('段落“上了线。”')
  expect(describeSaved(blocks, '1')).toBe('配图“摊开的手机”')
})

test('开篇随后段保存时说段落', () => {
  const blocks: Block[] = [
    { type: 'paragraph', text: '上了线。' },
    { type: 'paragraph', text: '第二段。' },
  ]
  expect(describeSaved(blocks, '1')).toBe('段落“第二段。”')
})

test('步骤带序号', () => {
  const blocks: Block[] = [{ type: 'steps', items: ['先听完', '再开口'] }]
  expect(describeSaved(blocks, '0.i1')).toBe('步骤 2“再开口”')
})

test('排版名和职责名分开', () => {
  expect(LAYOUT_LABEL.paragraph).toBe('段落')
  expect(LAYOUT_LABEL.section).toBe('章节')
  expect(LAYOUT_LABEL.heading).toBe('小标题')
  expect(LAYOUT_LABEL.term).toBe('名词')
  expect(LAYOUT_LABEL.steps).toBe('步骤')
  expect(LAYOUT_LABEL.quote).toBe('引用')
  expect(LAYOUT_LABEL.code).toBe('代码')
  expect(LAYOUT_LABEL.figure).toBe('配图')
  expect(LAYOUT_LABEL.compare).toBe('对照')
  expect(LAYOUT_LABEL.divider).toBe('分割线')
  expect(ROLE_LABEL.scene).toBe('场景')
  expect(ROLE_LABEL.judgment).toBe('判断')
  expect(ROLE_LABEL.cost).toBe('代价')
  expect(ROLE_LABEL.termText).toBe('释义')
  expect(ROLE_LABEL.compareItem).toBe('对照项')
  expect(ROLE_LABEL.compareNote).toBe('说明')
  expect(HEAD_LOCK_REASON.title).toBe('公众号稿始终保留标题，可以修改文字')
  expect(HEAD_LOCK_REASON.digest).toBe('公众号稿始终保留摘要，可以修改文字')
  expect(HEAD_LOCK_REASON.cover).toBe('封面固定在这一格，可以先留空，导出前再补上')
})

test('连续段落只在第一格记下排版名，黄砖不另记职责', () => {
  const marks = bodyFieldMarks([
    { type: 'paragraph', text: '甲。' },
    { type: 'paragraph', text: '乙。' },
    { type: 'paragraph', text: '先确认。', theme: '黄砖', cost: '人回来不等于买成。' },
  ])
  expect(marks).toEqual([
    { anchor: '0', layout: '段落' },
    { anchor: '1', placeholder: '段落' },
    { anchor: '2', placeholder: '段落' },
    { anchor: '2.cost' },
  ])
})

test('开篇随后段不重复段落名，配图块打断连续段落后再标段落', () => {
  const marks = bodyFieldMarks([
    { type: 'paragraph', text: '一。' },
    { type: 'paragraph', text: '二。' },
    { type: 'figure', file: 'a.jpg', title: '', script: '', caption: '' },
    { type: 'paragraph', text: '三。' },
  ])
  expect(marks).toEqual([
    { anchor: '0', layout: '段落' },
    { anchor: '1', placeholder: '段落' },
    { anchor: '2', layout: '配图' },
    { anchor: '3', layout: '段落' },
  ])
})

test('配图打断连续段落后再标段落，黄砖仍是段落', () => {
  const marks = bodyFieldMarks([
    { type: 'paragraph', text: '一。' },
    { type: 'paragraph', text: '二。' },
    { type: 'figure', file: 'a.jpg', title: '', script: '', caption: '' },
    { type: 'paragraph', text: '先确认。', theme: '黄砖', cost: '人回来不等于买成。' },
  ])
  expect(marks).toEqual([
    { anchor: '0', layout: '段落' },
    { anchor: '1', placeholder: '段落' },
    { anchor: '2', layout: '配图' },
    { anchor: '3', layout: '段落' },
    { anchor: '3.cost' },
  ])
})

test('段落、代价和名词释义保存时分开说', () => {
  const blocks: Block[] = [
    { type: 'paragraph', text: '先确认两件事。', theme: '黄砖', cost: '人回来不等于买成。' },
    { type: 'term', name: '同步返回', text: '付款页把人送回来。' },
  ]
  expect(describeSaved(blocks, '0')).toBe('段落“先确认两件事。”')
  expect(describeSaved(blocks, '0.cost')).toBe('代价“人回来不等于买成。”')
  expect(describeSaved(blocks, '1.name')).toBe('名词“同步返回”')
  expect(describeSaved(blocks, '1.text')).toBe('释义“付款页把人送回来。”')
})

test('稿件路径不再由状态推导', () => {
  const source = readFileSync(new URL('../../web/src/lib/labels.ts', import.meta.url), 'utf8')
  expect(source.includes('articleFile')).toBe(false)
})

test('出站稿件路径按渠道拼', () => {
  expect(outboxFile('xiaohongshu', '01')).toBe('xiaohongshu/notes/01.json')
  expect(outboxFile('x', '01')).toBe('x/posts/01.json')
  expect(outboxFile('zhihu', '01')).toBe('zhihu/articles/01.json')
  expect(outboxFile('sspai', '01')).toBe('sspai/articles/01.json')
  expect(outboxFile('v2ex', '01')).toBe('v2ex/articles/01.json')
  expect(outboxFile('juejin', '01')).toBe('juejin/articles/01.json')
  expect(outboxFile('appinn', '01')).toBe('appinn/articles/01.json')
  expect(outboxFile('jike', '01')).toBe('jike/posts/01.json')
  expect(filmFile('douyin', 'edu-01')).toBe('douyin/films/edu-01.json')
  expect(filmFile('wechat-channels', 'edu-01')).toBe('wechat-channels/films/edu-01.json')
  expect(outboxFile('wechat-pic', '01')).toBe('wechat-pic/notes/01.json')
})

test('对照表左右格保存时分开说', () => {
  const blocks: Block[] = [{ type: 'compare', rows: [{ left: '当场能说', right: '事后再补' }] }]
  expect(describeSaved(blocks, '0.r0l')).toBe('对照项“当场能说”')
  expect(describeSaved(blocks, '0.r0r')).toBe('说明“事后再补”')
})

test('分割线保存时只说模块名', () => {
  const blocks: Block[] = [{ type: 'divider' }]
  expect(describeSaved(blocks, '0')).toBe('分割线')
})

test('载入和失败写成任务句', () => {
  expect(pageLoading).toBe('正在打开')
  expect(pageUnavailable).toBe('这一页暂时无法打开，请确认 Onebis 正在运行，然后重试')
})

test('徽章 class 按状态', () => {
  expect(statusBadgeClass('review')).toBe('status-badge status-badge-review')
  expect(statusBadgeClass('published')).toBe('status-badge status-badge-published')
  expect(statusBadgeClass('draft')).toBe('status-badge status-badge-draft')
})

test('选择器 class 按状态', () => {
  expect(statusPickerClass('draft')).toBe('status-picker-draft')
  expect(statusPickerClass('review')).toBe('status-picker-review')
  expect(statusPickerClass('published')).toBe('status-picker-published')
})

test('顶栏只区分保存中和已保存，摘句和失败走 toast', () => {
  expect(savePhase(true)).toBe('saving')
  expect(savePhase(false)).toBe('saved')
  expect(savePhaseClass('saving')).toBe('ship-save-status is-saving')
  expect(savePhaseClass('saved')).toBe('ship-save-status is-saved')
  expect(savePhaseText('saving')).toBe('保存中')
  expect(savePhaseText('saved')).toBe('已保存')
  expect(saveStatusTitle('saving', 'wechat/articles/01.json')).toBe('保存中 · wechat/articles/01.json')
  expect(saveStatusTitle('saved', 'wechat/articles/01.json')).toBe('已保存 · wechat/articles/01.json')
  expect(saveToastText({ text: '', error: false })).toBe('')
  expect(saveToastText({ text: '标题', error: false })).toBe('已保存 · 标题')
  expect(saveToastText({ text: '段落“拒审带来返工，迫使开发者在客户端…”', error: false })).toBe('已保存 · 段落“拒审带来返工，迫使开发者在客户端…”')
  expect(saveToastText({ text: '', error: true })).toBe('保存失败')
  expect(saveToastText({ text: '保存失败', error: true })).toBe('保存失败')
  expect(saveToastText({ text: '夹具不能写回', error: true })).toBe('保存失败 · 夹具不能写回')
})

test('collection 和路径对应渠道', () => {
  expect(collectionChannel('wechat.articles')).toBe('wechat')
  expect(collectionChannel('xiaohongshu.notes')).toBe('xiaohongshu')
  expect(collectionChannel('x.posts')).toBe('x')
  expect(collectionChannel('weibo.posts')).toBe('weibo')
  expect(collectionChannel('threads.posts')).toBe('threads')
  expect(collectionChannel('bluesky.posts')).toBe('bluesky')
  expect(collectionChannel('mastodon.posts')).toBe('mastodon')
  expect(collectionChannel('zhihu.articles')).toBe('zhihu')
  expect(collectionChannel('sspai.articles')).toBe('sspai')
  expect(collectionChannel('v2ex.articles')).toBe('v2ex')
  expect(collectionChannel('jike.posts')).toBe('jike')
  expect(collectionChannel('douyin.films')).toBe('douyin')
  expect(collectionChannel('looks.productions')).toBe(null)
  expect(collectionChannel('unknown')).toBe(null)
  expect(pathChannel('/')).toBe('desk')
  expect(pathChannel('/wechat-pic/notes')).toBe('wechat-pic')
  expect(pathChannel('/wechat-channels/films')).toBe('wechat-channels')
  expect(pathChannel('/xiaohongshu/notes')).toBe('xiaohongshu')
  expect(pathChannel('/x/posts')).toBe('x')
  expect(pathChannel('/weibo/posts')).toBe('weibo')
  expect(pathChannel('/threads/posts')).toBe('threads')
  expect(pathChannel('/bluesky/posts')).toBe('bluesky')
  expect(pathChannel('/mastodon/posts')).toBe('mastodon')
  expect(pathChannel('/zhihu/articles')).toBe('zhihu')
  expect(pathChannel('/sspai/articles')).toBe('sspai')
  expect(pathChannel('/v2ex/articles')).toBe('v2ex')
  expect(pathChannel('/juejin/articles')).toBe('juejin')
  expect(pathChannel('/appinn/articles')).toBe('appinn')
  expect(pathChannel('/jike/posts')).toBe('jike')
  expect(pathChannel('/looks/productions')).toBe(null)
  expect(pathChannel('/douyin/films')).toBe('douyin')
  expect(pathChannel('/help')).toBe(null)
})

test('预览按渠道分成手机和浏览器', () => {
  for (const channel of ['wechat', 'xiaohongshu', 'wechat-pic', 'x', 'weibo', 'threads', 'bluesky', 'mastodon', 'jike', 'zhihu', 'douyin', 'wechat-channels'] as const) {
    expect(previewChrome(channel)).toBe('phone')
  }
  expect(previewHost('x')).toBe('x.com')
  expect(previewHost('zhihu')).toBe('zhihu.com')
  for (const channel of ['sspai', 'v2ex', 'juejin', 'appinn'] as const) {
    expect(previewChrome(channel)).toBe('browser')
  }
  expect(previewHost('sspai')).toBe('sspai.com')
  expect(previewHost('v2ex')).toBe('v2ex.com')
  expect(previewHost('juejin')).toBe('juejin.cn')
  expect(previewHost('appinn')).toBe('appinn.com')
  expect(previewHost('mastodon')).toBe('')
  expect(previewChrome('desk')).toBe(null)
  expect(previewChrome(null)).toBe(null)
})

test('发出日只留年月日', () => {
  expect(calendarDay('2026-09-02')).toBe('2026-09-02')
  const instant = new Date('2026-09-02T12:00:00Z')
  const month = String(instant.getMonth() + 1).padStart(2, '0')
  const day = String(instant.getDate()).padStart(2, '0')
  expect(calendarDay(' 2026-09-02T12:00:00Z ')).toBe(`${instant.getFullYear()}-${month}-${day}`)
  expect(calendarDay('')).toBe('')
  expect(calendarDay(null)).toBe('')
  expect(calendarDay(undefined)).toBe('')
})
