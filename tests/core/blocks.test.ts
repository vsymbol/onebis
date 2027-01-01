import { test, expect } from 'vitest';
import {
  articleSections,
  articleTextLength,
  blocksText,
  diffBlockChanges,
  embedArticleImages,
  figureCornerRadius,
  isBitmapFigure,
  parseBlock,
  renderBlocks,
  renderBlocksForPaste,
  renderInline,
  renderStudioBlocks,
  renderMarkdownBlocks,
  renderPreviewText,
  renderZhihuBlocks,
  renderZhihuStudioBlocks,
} from '../../src/core/blocks.ts'
import { fieldHits } from '../../src/core/preview.ts'

const blocks = [
  { type: 'paragraph' as const, text: '切到后台，不是退出', theme: '黄砖' as const, cost: '进了后台，不能按关网页那套来处理。' },
  { type: 'heading' as const, text: '关了页面，会话还在' },
  { type: 'paragraph' as const, text: '这是一段说明。' },
  { type: 'compare' as const, rows: [{ left: '网页关掉', right: '应用进后台' }] },
  { type: 'steps' as const, items: ['先定进后台做什么', '再写释放'] },
  { type: 'quote' as const, text: '缺了会坏什么。' },
  { type: 'figure' as const, file: '01-web-vs-phone.svg', script: '', caption: '电脑关的是这一页。' },
  { type: 'divider' as const },
  { type: 'paragraph' as const, text: '给本号加星标。' },
]

test('抽出纯文本供检查', () => {
  const t = blocksText(blocks)
  expect(t).toMatch(/切到后台，不是退出/)
  expect(t).toMatch(/给本号加星标/)
})

test('文章章节目录只收集有标题的章节块，并保留编号与正文标题', () => {
  expect(articleSections([
    { type: 'paragraph', text: '开场' },
    { type: 'section', no: '01', title: '第一章' },
    { type: 'section', no: ' ', title: '' },
    { type: 'section', no: '02', title: '第二章' },
  ])).toEqual([
    { anchor: '1', no: '01', title: '第一章' },
    { anchor: '3', no: '02', title: '第二章' },
  ])
})

test('章节没有序号时，渲染和纯文本都不留空序号位', () => {
  for (const html of [
    renderBlocks([{ type: 'section', no: '', title: '没有序号的章节' }]),
    renderStudioBlocks([{ type: 'section', no: '', title: '没有序号的章节' }]),
  ]) {
    expect(html).not.toContain('margin-right:0.4em')
    expect(html).toContain('>没有序号的章节</h2>')
  }
  const numbered = renderBlocks([{ type: 'section', no: '02', title: '有序号的章节' }])
  expect(numbered).toContain('margin-right:0.4em')
  expect(blocksText([{ type: 'section', no: '', title: '没有序号的章节' }])).toBe('没有序号的章节')
  expect(blocksText([{ type: 'section', no: '02', title: '有序号的章节' }])).toBe('02 有序号的章节')
})

test('渲染内联样式且不含 class', () => {
  const html = renderBlocks(blocks)
  expect(html).toMatch(/style=/)
  expect(html.includes('class=')).toBe(false)
  expect(html).toMatch(/<section/)
  expect(html.includes('<table')).toBe(false)
  expect(html).toMatch(/wechat-article-images/)
  expect(html).toMatch(/font-size:17px/)
})

test('对照表用灰砖行排版，左标签与右说明同一行', () => {
  const html = renderBlocks([
    { type: 'compare', rows: [{ left: '安卓端', right: '插件先截断旧文件再写入。' }] },
  ])
  expect(html).toMatch(/background:#f4f4f5/)
  expect(html).toMatch(/<strong[^>]*>安卓端<\/strong><span[^>]*>插件先截断旧文件再写入。<\/span>/)
  expect(html.includes('<table')).toBe(false)
})

test('代码块保留原始空白，只高亮显式声明的语言', () => {
  const source = 'const raw = await nativeReadText(key)\nlet msgs = []\nif (raw) {\n  try {\n    const parsed = JSON.parse(raw)\n    if (Array.isArray(parsed)) msgs = parsed\n  } catch {\n    /* 解析失败，当作没有数据 */\n  }\n}'
  const studio = renderStudioBlocks([{ type: 'code', text: source, language: 'javascript' }])
  expect(studio).toContain('class="code-block is-long"')
  expect(studio).toContain('data-language="javascript"')
  expect(studio).toContain('>JavaScript</span>')
  expect(studio).toContain('white-space:pre')
  expect(studio).toContain('\n  <span style="color:var(--color-ai);">try</span>')
  expect(studio).toContain('data-code-action="copy"')
  expect(studio).toContain('data-code-action="expand"')
  const zhihuStudio = renderZhihuStudioBlocks([{ type: 'code', text: source, language: 'javascript' }], '01')
  expect(zhihuStudio).toContain('class="code-block is-long"')
  expect(zhihuStudio).toContain('data-code-action="copy"')
  expect(zhihuStudio).toContain('data-code-action="expand"')
  expect(zhihuStudio).toContain('data-code-source')

  const plain = renderStudioBlocks([{ type: 'code', text: '第一行\n  第二行' }])
  expect(plain).toContain('第一行\n  第二行')
  expect(plain).not.toContain('data-language=')
  expect(plain).not.toContain('<span style=')

  const exported = renderBlocks([{ type: 'code', text: source, language: 'javascript' }])
  expect(exported).toContain("font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,'Hiragino Sans GB','PingFang SC',monospace")
  expect(exported).toContain('<span style="color:#7c3aed;">try</span>')
  expect(exported).toContain('white-space:pre;overflow:auto;')
  expect(exported).not.toContain('data-code-action=')

  const paste = renderBlocksForPaste([{ type: 'code', text: source, language: 'javascript' }])
  expect(paste).toContain('<pre')
  expect(paste).toContain('<code')
  expect(paste).toContain('try {')
  expect(paste).not.toContain('<span')
})

test('多行引用逐段输出，不再压成一段连贯文本', () => {
  const html = renderBlocks([{ type: 'quote', text: '第一段。\n第二段。' }])
  expect(html).toContain('<p style="margin:0 0 0.55em;">第一段。</p><p style="margin:0 0 0;">第二段。</p>')
  expect(html).not.toContain('第一段。第二段。')
})

test('onebis 预览的配图延后解码，导出正文不带加载属性', () => {
  const figure = { type: 'figure' as const, file: 'a.png', script: '', caption: '示意图' }
  const studio = renderStudioBlocks([figure], '19', undefined, { 'a.png': { width: 1152, height: 864 } })
  expect(studio).toContain('loading="lazy"')
  expect(studio).toContain('decoding="async"')
  expect(studio).toContain('width="1152"')
  expect(studio).toContain('height="864"')
  const exported = renderBlocks([figure])
  expect(exported).not.toContain('loading=')
  expect(exported).not.toContain('decoding=')
  expect(exported).not.toContain('width=')
  expect(exported).not.toContain('height=')
})

test('还没有图像时，工作室预览用画框里的生图说明和图注占位', () => {
  const pending = {
    type: 'figure' as const,
    file: '',
    script: '手机和服务器各走一条。',
    caption: '图 1：通用聊天窗口需要补充背景说明。',
  }
  const studio = renderStudioBlocks([pending])
  expect(studio).toContain('手机和服务器各走一条。')
  expect(studio).toContain('图 1：通用聊天窗口需要补充背景说明。')
  expect(studio).not.toContain('<img')
  expect(studio).toContain('data-preview="0"')
  expect(studio).toContain('data-preview="0.script"')
  expect(studio).toContain('data-preview="0.caption"')
  expect(studio).not.toContain('0.title')
  expect(studio.indexOf('data-preview="0.script"')).toBeLessThan(studio.indexOf('data-preview="0.caption"'))
  expect(studio).toMatch(/<figcaption data-preview="0\.caption"[^>]*>图 1：通用聊天窗口需要补充背景说明。<\/figcaption>/)
  expect([...studio.matchAll(/data-preview="([^"]+)"/g)].map((match) => match[1]).sort()).toEqual(
    fieldHits([pending]).map((hit) => hit.anchor).sort(),
  )
  const namedWithoutSize = renderStudioBlocks([{ ...pending, file: 'missing.png' }], '01', undefined, {})
  expect(namedWithoutSize).toContain('<img')
  expect(namedWithoutSize).toContain('/wechat-article-images/01/missing.png')
  expect(namedWithoutSize).not.toContain('手机和服务器各走一条。')
  expect(namedWithoutSize).toContain('图 1：通用聊天窗口需要补充背景说明。')
  const ready = renderStudioBlocks(
    [{ ...pending, file: 'ready.png' }],
    '01',
    undefined,
    { 'ready.png': { width: 800, height: 600 } },
  )
  expect(ready).toContain('<img')
  expect(ready).not.toContain('手机和服务器各走一条。')
  expect(ready).toContain('图 1：通用聊天窗口需要补充背景说明。')
  for (const pasted of [renderBlocksForPaste([pending]), renderZhihuBlocks([pending]), renderMarkdownBlocks([pending])]) {
    expect(pasted).toContain('图 1：通用聊天窗口需要补充背景说明。')
    expect(pasted).not.toContain('手机和服务器各走一条。')
  }
  const zhihu = renderZhihuStudioBlocks([pending], '01')
  expect(zhihu).toContain('手机和服务器各走一条。')
  expect(zhihu).toContain('图 1：通用聊天窗口需要补充背景说明。')
  expect(zhihu).toContain('<figure data-preview="0"')
  expect(zhihu).toContain('<figcaption data-preview="0.caption"')
  expect(parseBlock({ type: 'figure', file: 'a.jpg', title: '旧配图名', caption: '只有图注。' }, 'blocks[0]')).toEqual({
    type: 'figure',
    file: 'a.jpg',
    script: '',
    caption: '只有图注。',
  })
  expect(() => parseBlock({ type: 'figure', file: '../x.png', caption: '' }, 'blocks[0]')).toThrow(/figure\.file 不合法/)
})

test('粘贴正文用占位，不带本机图片地址', () => {
  const html = renderBlocksForPaste(blocks)
  expect(html).toMatch(/【配图，粘贴后在此处上传】/)
  expect(html.includes('/wechat-article-images/')).toBe(false)
  expect(renderBlocks(blocks)).toMatch(/wechat-article-images/)
})

test('少数派预上传配图后，Markdown 使用站内 CDN 地址并保留图注', () => {
  const urls: Record<string, string> = { '01-web-vs-phone.svg': 'https://cdnfile.sspai.com/articles/one.jpg' }
  const md = renderMarkdownBlocks(blocks, (file) => urls[file])
  expect(md).toContain('![](https://cdnfile.sspai.com/articles/one.jpg)\n\n电脑关的是这一页。')
  expect(md).not.toContain('【配图，粘贴后在此处上传】')
  expect(renderMarkdownBlocks(blocks)).toContain('【配图，粘贴后在此处上传】电脑关的是这一页。')
})

test('整篇粘贴把配图嵌进正文，不留本机地址', () => {
  const html = renderBlocks(blocks)
  const out = embedArticleImages(html, [{ file: '01-web-vs-phone.svg', dataUrl: 'data:image/png;base64,xx' }])
  expect(out).toMatch(/data:image\/png;base64,xx/)
  expect(out.includes('/wechat-article-images/')).toBe(false)
  expect(out).toMatch(/电脑关的是这一页/)
})

test('工作室正文块统一走预览字体变量，粘贴稿保留固定中文字体', () => {
  const sample = [
    { type: 'section' as const, no: '01', title: '章节' },
    { type: 'term' as const, name: '术语', text: '说明' },
    { type: 'heading' as const, text: '小标题' },
    { type: 'paragraph' as const, text: '正文含“中文引号”。' },
    { type: 'paragraph' as const, text: '判断', theme: '黄砖' as const, cost: '代价' },
    { type: 'steps' as const, items: ['第一步', '第二步'] },
    { type: 'quote' as const, text: '引用' },
  ]
  const studio = renderStudioBlocks(sample)
  expect(studio).toContain('font-family:var(--preview-body-font, var(--font-sans))')
  expect(studio).not.toContain("font-family:'Hiragino Sans GB','PingFang SC',sans-serif")
  const paste = renderBlocks(sample)
  expect(paste).toContain("font-family:'Hiragino Sans GB','PingFang SC',sans-serif")
  expect(paste).not.toContain('var(--preview-body-font')
  expect(renderPreviewText('“社交短稿”')).toContain('font-family:var(--preview-body-font, var(--font-sans))')
})

test('开篇不印职责词，章节做成黑砖', () => {
  const html = renderBlocks([
    { type: 'paragraph', text: '你一人做应用。' },
    { type: 'section', no: '01', title: '支付全链路' },
    { type: 'term', name: '同步返回', text: '付款页把用户送回应用。不改订单。' },
    { type: 'heading', text: '三种错误做法' },
    { type: 'quote', text: '不作参考。' },
    { type: 'paragraph', text: '一笔购买要走六步。', theme: '黄砖', cost: '看得见的只有一半。' },
    { type: 'divider' },
    { type: 'paragraph', text: '回到现场。' },
  ])
  expect(html.includes('>场景<')).toBe(false)
  expect(html.includes('>判断<')).toBe(false)
  expect(html.includes('>代价<')).toBe(false)
  expect(html.includes('>章节<')).toBe(false)
  expect(html.includes('>收束<')).toBe(false)
  expect(html.includes('>名词<')).toBe(false)
  expect(html).toMatch(/line-height:1.85;font-size:17px/)
  expect(html).toMatch(/background:#111/)
  expect(html).toMatch(/#facc15/)
  expect(html).toMatch(/>01<\/span>/)
  expect(html).toMatch(
    /<h2 style="margin:0;font-family:'Hiragino Sans GB','PingFang SC',sans-serif;font-size:20px;color:#fff;font-weight:600;line-height:1.35;">/
  )
  expect(html).toMatch(/支付全链路<\/h2>/)
  expect(html).toMatch(/>同步返回&nbsp;<\/span>/)
  expect(html).toMatch(/<h3 style="[^"]*font-size:17px/)
  expect(html).toMatch(/border-left:2px solid #525252/)
  expect(html.includes('border-left:3px solid #c45c48')).toBe(false)
  expect(html).toMatch(/color:#111111/)
  const studio = renderStudioBlocks([
    { type: 'paragraph', text: '你一人做应用。' },
    { type: 'paragraph', text: '正文跟页面走。' },
    { type: 'quote', text: '不作参考。' },
  ])
  expect(studio).toMatch(/color:var\(--color-ink\)/)
  expect(studio).toMatch(/color:var\(--color-muted\)/)
  expect(studio.includes('color:#111111')).toBe(false)
  expect(studio.includes('color:#525252')).toBe(false)
})

test('无图注时不渲染图注栏', () => {
  const html = renderBlocks([{ type: 'figure', file: '01-scene-1.jpg', script: '', caption: '' }])
  expect(html).toMatch(/01-scene-1.jpg/)
  expect(html.includes('figcaption')).toBe(false)
  expect(html.includes('border:1px solid')).toBe(false)
  const paste = renderBlocksForPaste([{ type: 'figure', file: '01-scene-1.jpg', script: '', caption: '' }])
  expect(paste).toMatch(/【配图，粘贴后在此处上传】<\/p>/)
  expect(paste.includes('figcaption')).toBe(false)
})

test('位图配图圆角收边，SVG 铺在底色上', () => {
  expect(isBitmapFigure('01-scene-1.jpg')).toBe(true)
  expect(isBitmapFigure('01-roles.png')).toBe(true)
  expect(isBitmapFigure('01-cover.webp')).toBe(true)
  expect(isBitmapFigure('01-loop.gif')).toBe(true)
  expect(isBitmapFigure('01-order-states.svg')).toBe(false)
  for (const file of ['01-cover.webp', '01-loop.gif']) {
    expect(parseBlock({ type: 'figure', file, caption: '', script: '' }, 'blocks[0]').file).toBe(file)
  }
  expect(figureCornerRadius(358, 358)).toBe(14)
  expect(figureCornerRadius(0, 100)).toBe(0)
  const jpg = renderBlocks([{ type: 'figure', file: '01-scene-1.jpg', script: '', caption: '' }])
  expect(jpg).toMatch(/border-radius:14px/)
  expect(jpg.includes('border:1px solid')).toBe(false)
  const svg = renderBlocks([{ type: 'figure', file: '01-order-states.svg', script: '', caption: '' }])
  expect(svg.includes('border-radius:14px')).toBe(false)
  const beside = renderBlocks([
    { type: 'paragraph', text: '应用上了线。' },
    { type: 'figure', file: '01-scene-1.jpg', script: '', caption: '' },
  ])
  expect(beside).toMatch(/border-radius:14px/)
  const paste = renderBlocksForPaste([{ type: 'figure', file: '01-scene-1.jpg', script: '', caption: '' }])
  expect(paste.includes('border-radius')).toBe(false)
})

test('配图是独立的块，跟在对应段落后面', () => {
  const html = renderBlocks([
    { type: 'paragraph', text: '应用上了线。' },
    { type: 'figure', file: '01-scene-1.jpg', script: '', caption: '一个人，应用上了线。' },
    { type: 'paragraph', text: '用户来问。' },
    { type: 'figure', file: '01-scene-2.jpg', script: '', caption: '用户拿着扣款记录来问。' },
  ])
  expect(html).toMatch(/01-scene-1.jpg/)
  expect(html).toMatch(/01-scene-2.jpg/)
  expect(html.indexOf('应用上了线。') < html.indexOf('01-scene-1.jpg')).toBe(true)
  expect(html.indexOf('01-scene-1.jpg') < html.indexOf('用户来问。')).toBe(true)
  expect(html.includes('background:#f3f3f1')).toBe(false)
  expect(html.includes('padding:0 16px')).toBe(false)
  expect(html.includes('title="双击放大"')).toBe(false)
  expect(html.includes('-16px')).toBe(false)
  const paste = renderBlocksForPaste([
    { type: 'paragraph', text: '应用上了线。' },
    { type: 'figure', file: '01-scene-1.jpg', script: '', caption: '一个人，应用上了线。' },
  ])
  expect(paste).toMatch(/【配图，粘贴后在此处上传】/)
  expect(paste.includes('/wechat-article-images/')).toBe(false)
})

test('开篇三段和一张配图各自成块', () => {
  const html = renderBlocks([
    { type: 'paragraph', text: '第一段。' },
    { type: 'paragraph', text: '第二段。' },
    { type: 'paragraph', text: '第三段。' },
    { type: 'figure', file: 'scene.jpg', script: '', caption: '只配一张图。' },
  ])
  expect(html).toMatch(/第一段。/)
  expect(html).toMatch(/第二段。/)
  expect(html).toMatch(/第三段。/)
  expect([...html.matchAll(/scene\.jpg/g)].length).toBe(1)
})

test('分割线只画一条线，不另起一章', () => {
  const html = renderBlocks([
    { type: 'divider' },
    { type: 'paragraph', text: '用户再从微信跳回应用时，先查单。' },
  ])
  expect(html).toMatch(/border-top:1px solid #e6e6e4/)
  expect(html.includes('<h2')).toBe(false)
  expect(html).toMatch(/先查单/)
})

test('成对反引号转成 code，不成对则原样转义', () => {
  const html = renderBlocks([{ type: 'paragraph', text: '时机叫 `pagehide`，然后结束。' }])
  expect(html).toMatch(/<code style=/)
  expect(html).toContain("font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,'Hiragino Sans GB','PingFang SC',monospace")
  expect(html).toMatch(/>pagehide<\/code>/)
  expect(html.includes('class=')).toBe(false)
  const unmatched = renderBlocks([{ type: 'paragraph', text: '只有一个 ` 符号' }])
  expect(unmatched.includes('<code')).toBe(false)
  expect(unmatched).toMatch(/只有一个 ` 符号/)
})

test('小标题靠自身间距收组，不另包一层', () => {
  const html = renderBlocks([
    { type: 'section', no: '01', title: '一笔购买要走六步' },
    { type: 'paragraph', text: '一共六步。' },
    { type: 'heading', text: '订单为什么写在服务器上' },
    { type: 'paragraph', text: '客户端在用户的手机里。' },
    { type: 'paragraph', text: '一换手机，记录就对不上了。' },
    { type: 'heading', text: '收多少钱由服务器定' },
    { type: 'steps', items: ['按订单来定。'] },
  ])
  expect(html).toMatch(/<h3 style="[^"]*margin:2em 0 0\.35em/)
  expect(html).toMatch(/一共六步。<\/p><h3/)
  expect(html.includes('margin:1.65em 0 0;')).toBe(false)
  expect(html.includes('border-left:3px solid #c45c48')).toBe(false)
})

test('工作室预览按块打锚点，配图跟在对应文字后面', () => {
  const sample = [
    { type: 'paragraph' as const, text: '上了线。' },
    { type: 'figure' as const, file: 'a.jpg', script: '', caption: '一' },
    { type: 'paragraph' as const, text: '来问。' },
    { type: 'figure' as const, file: 'b.jpg', script: '', caption: '二' },
    { type: 'paragraph' as const, text: '后面的段。' },
    { type: 'figure' as const, file: 'c.svg', script: '', caption: '图' },
  ]
  const html = renderStudioBlocks(sample)
  expect(html).toMatch(/data-preview="0"/)
  expect(html.includes('data-preview="0.p0"')).toBe(false)
  expect(html).toMatch(/data-preview="2"/)
  expect(html.indexOf('a.jpg') < html.indexOf('来问')).toBeTruthy()
  expect(html.indexOf('来问') < html.indexOf('b.jpg')).toBeTruthy()
  expect(html.indexOf('b.jpg') < html.indexOf('后面的段')).toBeTruthy()
  expect(html.indexOf('后面的段') < html.indexOf('c.svg')).toBeTruthy()
  expect(renderBlocks(sample).includes('data-preview')).toBe(false)
})

test('工作室预览把对照格和名词释义打到格子上', () => {
  const html = renderStudioBlocks([
    { type: 'compare', rows: [{ left: '当场能说', right: '事后再补' }] },
    { type: 'term', name: '同步返回', text: '付款页把人送回来。' },
    { type: 'code', text: 'const a = 1' },
  ])
  expect(/data-preview="0"/.test(html)).toBe(false)
  expect(/data-preview="0\.r0"/.test(html)).toBe(false)
  expect(/data-preview="1"/.test(html)).toBe(false)
  expect(html).toMatch(/data-preview="0.r0l"/)
  expect(html).toMatch(/data-preview="0.r0r"/)
  expect(html).toMatch(/data-preview="1.name"/)
  expect(html).toMatch(/data-preview="1.text"/)
  expect(html).toMatch(/data-preview="2"/)
})

test('黄砖段落印出判断和代价，空代价不占一行', () => {
  const withCost = renderBlocks([
    { type: 'paragraph', text: '一笔购买要走六步。', theme: '黄砖', cost: '看得见的只有一半。' },
  ])
  expect(withCost).toMatch(/background:#facc15/)
  expect(withCost).toMatch(/font-size:21px/)
  expect(withCost).toMatch(/看得见的只有一半/)
  const empty = renderBlocks([{ type: 'paragraph', text: '一笔购买要走六步。', theme: '黄砖', cost: '  ' }])
  expect(empty).toMatch(/一笔购买要走六步/)
  expect(empty.includes('data-preview')).toBe(false)
  expect(/<p[^>]*>\s*<\/p>/.test(empty)).toBe(false)
})

test('段内换行拆成多段，不保留空行', () => {
  const html = renderBlocks([
    { type: 'paragraph', text: '第一句。\n第二句。\n\n第三句。' },
  ])
  expect(html).toMatch(/第一句。<\/p>/)
  expect(html).toMatch(/第二句。<\/p>/)
  expect(html).toMatch(/第三句。<\/p>/)
  expect(html.includes('<br')).toBe(false)
})

test('相连名词各是一条，名称和释义同一行', () => {
  const html = renderBlocks([
    { type: 'term', name: '订单', text: '写在服务器上。' },
    { type: 'term', name: '履约', text: '把权益写进应用。' },
    { type: 'paragraph', text: '后面的段。' },
  ])
  expect(html).toMatch(/background:#f4f4f5/)
  expect(html.includes('class=')).toBe(false)
  expect(html.includes('text-indent')).toBe(false)
  expect(html).toMatch(/padding:12px 14px;/)
  expect(html.includes('padding:12px 14px 8px;')).toBe(false)
  expect(html.includes('padding:0 14px 12px;')).toBe(false)
  expect(html).toMatch(/写在服务器上/)
  expect(html.indexOf('订单') < html.indexOf('履约')).toBe(true)
  expect(html.indexOf('履约') < html.indexOf('后面的段')).toBe(true)
})

test('名词条名称与释义同一行，中间留空，换行顶头', () => {
  const html = renderBlocks([{ type: 'term', name: '同步返回', text: '付款页把用户送回应用。' }])
  expect(html.includes('text-indent')).toBe(false)
  expect(html.includes('5.2em')).toBe(false)
  expect(html.includes('display:block')).toBe(false)
  expect(html).toMatch(/background:#f4f4f5/)
  expect(html).toMatch(/padding:12px 14px;/)
  expect(html).toMatch(/margin-right:0.5em/)
  expect(html).toMatch(/>同步返回&nbsp;<\/span>/)
  expect(html).toMatch(/付款页把用户送回应用/)
  expect(html.includes('class=')).toBe(false)
})

test('小标题分组的空档印到发出去的 HTML', () => {
  const html = renderBlocks([
    { type: 'heading', text: '订单为什么写在服务器上？' },
    { type: 'paragraph', text: '客户端在手机里。' },
    { type: 'heading', text: '支付结果为什么要分开？' },
    { type: 'paragraph', text: '两方各给一个结果。' },
  ])
  expect(html).toMatch(/<h3 style="[^"]*margin:2em 0 0\.35em/)
  expect(html).toMatch(/客户端在手机里。<\/p><h3/)
})

test('有序步骤渲染为 ol，无序列表渲染为 ul，缺省按有序', () => {
  const ordered = renderBlocks([{ type: 'steps', items: ['先听完', '再开口'] }])
  expect(ordered).toMatch(/<ol style="[^"]*list-style:decimal/)
  expect(ordered).toMatch(/<li[^>]*>先听完<\/li>/)
  expect(ordered).toMatch(/<li[^>]*>再开口<\/li>/)

  const unordered = renderBlocks([{ type: 'steps', items: ['先听完', '再开口'], ordered: false }])
  expect(unordered).toMatch(/<ul style="[^"]*list-style:disc/)
  expect(unordered.includes('<ol')).toBe(false)

  const implicit = renderBlocks([{ type: 'steps', items: ['先听完'] }])
  expect(implicit).toMatch(/<ol style=/)
})

test('正文字数不含代码与图注', () => {
  expect(articleTextLength([{ type: 'paragraph', text: '甲乙丙。' }])).toBe(4)
  expect(articleTextLength([{ type: 'code', text: 'const a = 1' }])).toBe(0)
  expect(articleTextLength([{ type: 'figure', file: 'a.jpg', script: '', caption: '图注不算' }])).toBe(0)
  expect(
    articleTextLength([
      { type: 'term', name: '名词', text: '释义' },
      { type: 'steps', items: ['甲', '乙'] },
      { type: 'paragraph', text: '上了线。' },
      { type: 'compare', rows: [{ left: '甲', right: '乙' }] },
      { type: 'paragraph', text: '判断', theme: '黄砖', cost: '代价' },
      { type: 'divider' },
      { type: 'paragraph', text: '收束。' },
    ]),
  ).toBe(4 + 2 + 4 + 2 + 4 + 3)
})

test('行内约定：反引号成代码，段外成对 ** 加粗，字面记号放反引号里', () => {
  expect(renderInline('把**底线**说清')).toMatch(/<strong>底线<\/strong>/)
  expect(renderInline('写成 `**` 是字面记号')).toMatch(/<code[^>]*>\*\*<\/code>/)
  expect(renderInline('不成对 ** 不加粗')).not.toMatch(/<strong>/)
  expect(renderInline('空记号 **** 不加粗')).not.toMatch(/<strong>/)
  expect(renderInline('标签 <img> 会转义，**加粗** 会生效')).toMatch(/&lt;img&gt;/)
  expect(renderInline('代码里的标记不加粗：`**`')).not.toMatch(/<strong>/)
  expect(renderInline('**不跨行\n加粗**')).not.toMatch(/<strong>/)
})

test('工作室预览用 KaTeX 渲染行内与行间公式', () => {
  const inline = renderStudioBlocks([{ type: 'paragraph', text: '质能方程 $E=mc^2$。' }])
  expect(inline).toContain('class="katex"')
  expect(inline).toContain('annotation encoding="application/x-tex">E=mc^2<')
  expect(inline).not.toContain('$E=mc^2$')

  const display = renderStudioBlocks([
    { type: 'paragraph', text: '推导如下。\n$$\n\\frac{a}{b}\n$$\n结束。' },
  ])
  expect(display).toContain('class="katex-display"')
  expect(display.match(/<p[^>]*>/g)?.length).toBe(3)
  expect(display).toContain('annotation encoding="application/x-tex">\\frac{a}{b}<')

  const strong = renderStudioBlocks([{ type: 'paragraph', text: '**公式 $x$ 成立**' }])
  expect(strong).toMatch(/<strong>公式 <span class="katex">/)

  const invalid = renderStudioBlocks([{ type: 'paragraph', text: '坏公式 $\\frac{1}$' }])
  expect(invalid).toContain('\\frac{1}')

  const zhihu = renderZhihuStudioBlocks([{ type: 'paragraph', text: '行内 $a+b$' }], '01')
  expect(zhihu).toContain('class="katex"')
  expect(zhihu).not.toContain('$a+b$')

  const fields = renderStudioBlocks([
    { type: 'section', no: '01', title: '能量 $E=mc^2$' },
    { type: 'term', name: '$O(n)$', text: '复杂度 $O(n\\log n)$' },
  ])
  expect(fields).not.toContain('$E=mc^2$')
  expect(fields).not.toContain('$O(n)$')
  expect(fields).not.toContain('$O(n\\log n)$')
})

test('公式不进入粘贴正文，代码和货币写法保持原样', () => {
  const exported = renderBlocks([{ type: 'paragraph', text: '公式 $a+b$ 保持原样' }])
  expect(exported).not.toContain('class="katex"')
  expect(exported).toContain('$a+b$')

  const pasted = renderBlocksForPaste([{ type: 'paragraph', text: '公式 $a+b$ 保持原样' }])
  expect(pasted).not.toContain('class="katex"')
  expect(pasted).toContain('$a+b$')

  const zhihu = renderZhihuBlocks([{ type: 'paragraph', text: '公式 $a+b$ 保持原样' }])
  expect(zhihu).not.toContain('class="katex"')
  expect(zhihu).toContain('$a+b$')

  const markdown = renderMarkdownBlocks([
    { type: 'paragraph', text: '推导：\n$$\n\\frac{a}{b}\n$$\n结束。' },
  ])
  expect(markdown).toContain('$$\n\\frac{a}{b}\n$$')

  const studio = renderStudioBlocks([
    { type: 'paragraph', text: '代码 `$a+b$` 不渲染，价格 $5 和 $10 也保持原样，字面量 \\$x\\$ 同理。' },
  ])
  expect(studio).toContain('<code')
  expect(studio).not.toContain('class="katex"')
  expect(studio).toContain('$5')
  expect(studio).toContain('$10')
  expect(studio).toContain('$x$')
})

test('知乎渲染器输出语义 HTML，零内联样式', () => {
  const html = renderZhihuBlocks([
    { type: 'section', no: '', title: '面试官到底想确认什么？' },
    { type: 'paragraph', text: '先说**结论**，再摆事实。' },
    { type: 'heading', text: '两类常见情境' },
    { type: 'steps', items: ['**岗位还在招吗？**核对编号', '流程适用吗'], ordered: true },
    { type: 'steps', items: ['写清职位'], ordered: false },
    { type: 'quote', text: '示例话术。' },
    { type: 'divider' },
    { type: 'paragraph', text: '利益相关：我是开发者。' },
  ])
  expect(html).toBe(
    [
      '<h2>面试官到底想确认什么？</h2>',
      '<p>先说<strong>结论</strong>，再摆事实。</p>',
      '<h3>两类常见情境</h3>',
      '<ol>\n<li><strong>岗位还在招吗？</strong>核对编号</li>\n<li>流程适用吗</li>\n</ol>',
      '<ul>\n<li>写清职位</li>\n</ul>',
      '<blockquote><p>示例话术。</p></blockquote>',
      '<hr>\n<p>利益相关：我是开发者。</p>',
    ].join('\n'),
  )
  expect(html.includes('style=')).toBe(false)
})

test('Markdown 渲染保留标题、列表和引用', () => {
  const text = renderMarkdownBlocks([
    { type: 'section', no: '', title: '做成过程' },
    { type: 'paragraph', text: '先写取舍。' },
    { type: 'steps', items: ['留在设备上', '需要时再发出'] },
    { type: 'quote', text: '不要催下载。' },
  ])
  expect(text).toBe(['## 做成过程', '先写取舍。', '1. 留在设备上\n2. 需要时再发出', '> 不要催下载。'].join('\n\n'))
})

test('旧块型和开篇配图位直接拒绝', () => {
  expect(() => parseBlock({ type: 'judgment', judgment: '先确认。', cost: '代价' }, 'blocks[0]')).toThrow(/块 type 不合法/)
  expect(() => parseBlock({ type: 'beforeAfter', before: '前', after: '后' }, 'blocks[0]')).toThrow(/块 type 不合法/)
  expect(() => parseBlock({ type: 'closing', text: '收束。' }, 'blocks[0]')).toThrow(/块 type 不合法/)
  expect(() => parseBlock({ type: 'hook', paras: ['一段。'], spots: [] }, 'blocks[0]')).toThrow(/块 type 不合法/)
  expect(() => parseBlock({ type: 'paragraph', text: '一段。', theme: '灰砖' }, 'blocks[0]')).toThrow(/paragraph\.theme 只接受黄砖/)
})

test('知乎渲染器带预览锚点，正文转义不吃字', () => {
  const html = renderZhihuStudioBlocks([{ type: 'paragraph', text: '一段 <说明>。' }])
  expect(html).toContain('data-preview="0"')
  expect(html).toContain('&lt;说明&gt;')
})


test('工作室首段段落可按需标记共享摘要角色', () => {
  const input = [
    { type: 'heading' as const, text: '引言' },
    { type: 'paragraph' as const, text: '第一段。' },
    { type: 'paragraph' as const, text: '第二段。' },
  ]
  const html = renderZhihuStudioBlocks(input, '01', undefined, { leadRole: 'digest' })
  expect(html.match(/data-preview-role="digest"/g)).toHaveLength(1)
  expect(html).toContain('<p data-preview="1" data-preview-role="digest">第一段。</p>')
  expect(html).toContain('<p data-preview="2">第二段。</p>')
  expect(renderZhihuStudioBlocks(input, '01')).not.toContain('data-preview-role')
})

test('工作室首张可用配图可按需标记共享封面角色', () => {
  const input = [
    { type: 'paragraph' as const, text: '开场。' },
    { type: 'figure' as const, file: '', script: '', caption: '占位图' },
    { type: 'figure' as const, file: 'first.png', script: '', caption: '首图' },
    { type: 'figure' as const, file: 'second.png', script: '', caption: '第二张' },
  ]
  const html = renderZhihuStudioBlocks(input, '01', undefined, { figureRole: 'cover' })
  expect(html.match(/data-preview-role="cover"/g)).toHaveLength(1)
  expect(html).toContain('<img loading="lazy" decoding="async" data-preview-role="cover" src="/wechat-article-images/01/first.png"')
  expect(html).toContain('<img loading="lazy" decoding="async" src="/wechat-article-images/01/second.png"')
  expect(renderZhihuStudioBlocks(input, '01')).not.toContain('data-preview-role')
})


test('正文差异把新增、改写和中间插入分开，不把后文误标成改写', () => {
  const p1 = { type: 'paragraph' as const, text: '第一段。' }
  const p2 = { type: 'paragraph' as const, text: '第二段。' }
  const p3 = { type: 'paragraph' as const, text: '第三段。' }
  expect(diffBlockChanges([], [p1])).toEqual({ arrived: [0], updated: [] })
  expect(diffBlockChanges([p1], [p1, p2])).toEqual({ arrived: [1], updated: [] })
  expect(diffBlockChanges([p1, p2], [{ ...p1, text: '改写后的第一段。' }, p2])).toEqual({ arrived: [], updated: [0] })
  expect(diffBlockChanges([p1, p3], [p1, p2, p3])).toEqual({ arrived: [1], updated: [] })
  expect(diffBlockChanges([p1, p2], [{ ...p1, text: '改写。' }, p2, p3])).toEqual({ arrived: [2], updated: [0] })
})
