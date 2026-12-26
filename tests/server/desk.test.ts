import { readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { test, expect } from 'vitest';
import { fileURLToPath } from 'node:url'
import { listenDesk } from '../../src/server/desk.ts'
import { copyZh } from '../../web/src/lib/copy/zh.ts'
import { createStagedArticle } from '../stagedArticle.ts'

async function get(port: number, path: string) {
  return fetch(`http://127.0.0.1:${port}${path}`)
}

test('阶段稿夹具为每次调用创建独立目录', () => {
  const first = createStagedArticle('_studio-desk-fixture-test')
  const second = createStagedArticle('_studio-desk-fixture-test')
  try {
    expect(first.id).not.toBe(second.id)
  } finally {
    first.cleanup()
    second.cleanup()
  }
})

test('阶段接口只接受本地 Onebis Origin', async () => {
  const article = createStagedArticle('_studio-desk-origin-test')
  const localhostArticle = createStagedArticle('_studio-desk-localhost-origin-test')
  const { port, close } = await listenDesk(0)
  try {
    const meta = JSON.parse(readFileSync(join(article.sourcePath, '..', 'item.json'), 'utf8')) as { revision: string }
    const stageBody = JSON.stringify({ stage: 'draft', expectedRevision: meta.revision })
    const url = `http://127.0.0.1:${port}/api/articles/${article.id}/stage`
    const withoutOrigin = await fetch(url, { method: 'POST', body: stageBody, headers: { 'content-type': 'application/json' } })
    expect(withoutOrigin.status).toBe(403)
    const foreignOrigin = await fetch(url, {
      method: 'POST',
      body: stageBody,
      headers: { origin: 'https://example.com', 'content-type': 'application/json' },
    })
    expect(foreignOrigin.status).toBe(403)
    const otherLocalPort = await fetch(url, {
      method: 'POST',
      body: stageBody,
      headers: { origin: 'http://localhost:8801', 'content-type': 'application/json' },
    })
    expect(otherLocalPort.status).toBe(403)
    const localOrigin = await fetch(url, {
      method: 'POST',
      body: stageBody,
      headers: { origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json' },
    })
    expect(localOrigin.status).toBe(200)
    const localhostMeta = JSON.parse(readFileSync(join(localhostArticle.sourcePath, '..', 'item.json'), 'utf8')) as { revision: string }
    const localhostOrigin = await fetch(`http://127.0.0.1:${port}/api/articles/${localhostArticle.id}/stage`, {
      method: 'POST',
      body: JSON.stringify({ stage: 'draft', expectedRevision: localhostMeta.revision }),
      headers: { origin: `http://localhost:${port}`, 'content-type': 'application/json' },
    })
    expect(localhostOrigin.status).toBe(200)
  } finally {
    await close()
    article.cleanup()
    localhostArticle.cleanup()
  }
})

test('伪造 Host 的只读 API 请求也会被拒绝', async () => {
  const http = await import('node:http')
  const { port, close } = await listenDesk(0)
  try {
    const result = await new Promise<{ status: number; body: string }>((resolve, reject) => {
      const req = http.request({ host: '127.0.0.1', port, path: '/api/settings', headers: { Host: `attacker.example:${port}` } }, (res) => {
        let body = ''
        res.setEncoding('utf8')
        res.on('data', (chunk) => { body += chunk })
        res.on('end', () => resolve({ status: res.statusCode ?? 0, body }))
      })
      req.on('error', reject)
      req.end()
    })
    expect(result.status).toBe(403)
    expect(result.body).not.toContain('contentRoot')
  } finally {
    await close()
  }
})

test('平台素材接口拒绝编码目录段，不返回内容根外文件', async () => {
  const probe = join(process.env.STUDIO_CONTENT_ROOT ?? '', '..', `outside-platform-${process.pid}.json`)
  writeFileSync(probe, JSON.stringify({ probe: 'must-not-leak' }))
  const { port, close } = await listenDesk(0)
  try {
    const response = await fetch(`http://127.0.0.1:${port}/platform-assets/wechat/..%2F..%2Foutside-platform-${process.pid}.json`)
    expect(response.status).toBe(404)
    expect(await response.text()).not.toContain('must-not-leak')
  } finally {
    await close()
    rmSync(probe, { force: true })
  }
})

test('JSON 请求体超过 8 MiB 时返回 413，不进入业务处理', async () => {
  const { port, close } = await listenDesk(0)
  try {
    const response = await fetch(`http://127.0.0.1:${port}/api/settings`, {
      method: 'PATCH',
      headers: {
        origin: `http://127.0.0.1:${port}`,
        'content-type': 'application/json',
        'content-length': String(8 * 1024 * 1024 + 1),
      },
      body: ' '.repeat(8 * 1024 * 1024 + 1),
    })
    expect(response.status).toBe(413)
    const payload = (await response.json()) as { error: string }
    expect(payload.error).toMatch(/8 MiB/)
  } finally {
    await close()
  }
}, 20_000)

test('跨稿搜索返回命中片段和稿件链接', async () => {
  const article = createStagedArticle('_studio-search-test')
  const { port, close } = await listenDesk(0)
  try {
    const r = await get(port, `/api/search?q=${encodeURIComponent('测试内容')}`)
    expect(r.status).toBe(200)
    const body = (await r.json()) as {
      query: string
      total: number
      items: { id: string; href: string; hits: { field: string; snippet: string }[] }[]
    }
    expect(body.query).toBe('测试内容')
    const row = body.items.find((item) => item.id === article.id)
    expect(row?.href).toBe(`/wechat/articles/${article.id}`)
    expect(row?.hits.some((hit) => hit.snippet.includes('测试内容'))).toBe(true)
    expect(body.total).toBeGreaterThan(0)

    const empty = await get(port, '/api/search?q=')
    expect((await empty.json()) as { total: number }).toMatchObject({ total: 0 })
  } finally {
    await close()
    article.cleanup()
  }
})

test('本机写作状态可查询且不加载', async () => {
  const { port, close } = await listenDesk(0)
  try {
    const r = await get(port, '/api/llm')
    expect(r.status).toBe(200)
    const body = (await r.json()) as { phase: string; line: string }
    expect(typeof body.phase).toBe('string')
    expect(typeof body.line).toBe('string')
  } finally {
    await close()
  }
})

test('壳层可打开，且不代理公网', async () => {
  const { port, close } = await listenDesk(0)
  try {
    for (const p of ['/', '/wechat', '/douyin', '/wechat/account', '/xiaohongshu', '/xiaohongshu/standards', '/x', '/llm']) {
      const r = await get(port, p)
      expect(r.status).toBe(200)
      const html = await r.text()
      expect(html).toMatch(/id="root"/)
      expect(html.includes('md.doocs.org')).toBe(false)
    }
    const png = await get(port, '/app-icon.png')
    expect(png.status).toBe(200)
    expect(png.headers.get('content-type') ?? '').toMatch(/image\/png/)
    const board = await get(port, '/note-images/xiaohongshu/01/01-1.png')
    expect(board.status).toBe(200)
    expect(board.headers.get('content-type') ?? '').toMatch(/image\/png/)
    const gone = await get(port, '/promo')
    expect(gone.status).toBe(200)
    const goneHtml = await gone.text()
    expect(goneHtml).toMatch(/id="root"/)
  } finally {
    await close()
  }
}, 20_000)

test('站点图标与轨顶标同源', async () => {
  const { port, close } = await listenDesk(0)
  try {
    const html = await (await get(port, '/')).text()
    expect(html).toMatch(/rel="icon"/)
    expect(html).toMatch(/href="\/app-icon.png"/)

    const icon = await get(port, '/app-icon.png')
    expect(icon.status).toBe(200)
    expect(icon.headers.get('content-type') ?? '').toMatch(/image\/png/)
  } finally {
    await close()
  }
})

test('DeskShell 引用 /app-icon.png', () => {
  const dir = dirname(fileURLToPath(import.meta.url))
  const shell = readFileSync(join(dir, '../../web/src/components/DeskShell.tsx'), 'utf8')
  const sidebar = readFileSync(join(dir, '../../web/src/components/Sidebar.tsx'), 'utf8')
  const rail = readFileSync(join(dir, '../../web/src/lib/queueAttention.ts'), 'utf8')
  expect(sidebar).toMatch(/src="\/app-icon.png"/)
  expect(shell).toMatch(/CommandPalette/)
  expect(sidebar).toMatch(/end=\{item.to === '\/'\}/)
  expect(shell.includes("label: '说明'")).toBe(false)
  expect(rail).toMatch(/to: '\/x'/)
  expect(rail).toMatch(/to: '\/xiaohongshu'/)
  expect(rail).toMatch(/to: '\/douyin'/)
  expect(rail).toMatch(/channel: 'wechat'/)
  expect(rail).toMatch(/channel: 'xiaohongshu'/)
  expect(rail.includes("label: '视频'")).toBe(false)
})

test('改稿栏：文字行与配图行可区分', () => {
  const root = dirname(fileURLToPath(import.meta.url))
  const page = [
    'pages/WechatArticles.tsx',
    'editor/WechatEditor.tsx',
    'editor/useArticleEditor.ts',
    'editor/useDocEditor.ts',
    'editor/ReaderPreview.tsx',
    'editor/previewSync.ts',
    'desk/outline.ts',
    'desk/DocOutline.tsx',
    'desk/DocHeader.tsx',
    'editor/ReadinessPanel.tsx',
    'desk/useDocOutline.ts',
    'editor/useEditStack.ts',
  ]
    .map((file) => readFileSync(join(root, '../../web/src', file), 'utf8'))
    .join('\n')
  expect(/>\s*下载\s*</.test(page)).toBe(false)
  expect(page.includes('cover-dl')).toBe(false)
  expect(page.includes('ship-copy')).toBe(false)
  expect(page.includes('ship-figure-hit')).toBe(false)
  expect(page.includes('ship-edit')).toBe(false)
  expect(page.includes('ship-flash')).toBe(false)
  expect(page).toMatch(/renderStudioBlockEntries\(\s*draft,\s*articleId,\s*\{/)
  expect(page).toMatch(/blockOutline/)
  expect(page).toMatch(/pick-outline/)
  expect(page).toMatch(/DocOutline/)
  expect(page).toMatch(/pick-outline-item/)
  expect(page.includes('pick-outline-label')).toBe(false)
  expect(page).toMatch(/scrollIntoView/)
  expect(page.includes('图 ${i + 1}')).toBe(false)
  const fields = readFileSync(join(root, '../../web/src/pages/ArticleBodyFields.tsx'), 'utf8')
  const bodyList = readFileSync(join(root, '../../src/core/bodyList.ts'), 'utf8')
  const copy = readFileSync(join(root, '../../web/src/components/CopyButton.tsx'), 'utf8')
  expect(fields).toMatch(/body-grow/)
  expect(page).toMatch(/onCommit/)
  expect(page).toMatch(/SaveStatusLine/)
  expect(page).toMatch(/useManuscriptSave/)
  expect(page).toMatch(/describeSaved/)
  expect(page).toMatch(/const file = article\.file/)
  expect(page.includes('describeSavedField')).toBe(false)
  expect(page.includes('describeSaveFailed')).toBe(false)
  expect(page.includes('saveError')).toBe(false)
  expect(page.includes('ship-toast')).toBe(false)
  expect(fields).toMatch(/body-just-saved/)
  expect(fields).toMatch(/body-figure/)
  const imageField = readFileSync(join(root, '../../web/src/components/ImageField.tsx'), 'utf8')
  expect(fields).toMatch(/<ImageField/)
  expect(fields).toMatch(/copyArticleFigure/)
  expect(fields).not.toContain('body-more')
  expect(imageField).toMatch(/notifyImageCopyResult/)
  expect(copyZh.blockUi.copied).toBe('已复制')
  const save = readFileSync(join(root, '../../web/src/components/saveStatus.tsx'), 'utf8')
  expect(save).toMatch(/SAVE_BUSY_MS/)
  expect(save).toMatch(/savePhase\(/)
  expect(save).toMatch(/saveToastText/)
  expect(save).toMatch(/<Popover\.Root/)
  expect(save).toMatch(/ship-save-detail/)
  expect(save.includes('ship-toast')).toBe(false)
  expect(save).toMatch(/notify\(toast,/)
  expect(save).toMatch(/DESK_MARK\.spinner/)
  expect(save).toMatch(/ship-save-retry/)
  expect(save).toMatch(/note\.text/)
  expect(save).toMatch(/note\.error/)
  expect(save).toMatch(/ship-save-chip/)
  expect(save.includes('Pencil')).toBe(false)
  expect(page.includes('note.error')).toBe(false)
  expect(save).toMatch(/ship-save-chip/)
  expect(page).toMatch(/saveNow/)
  expect(page).toMatch(/title\.trim\(\) !== doc\.title/)
  expect(page.includes("saving ? '保存中'")).toBe(false)
  expect(readFileSync(join(root, '../../web/src/editor/FieldCard.tsx'), 'utf8')).toMatch(/body-col/)
  expect(readFileSync(join(root, '../../web/src/editor/FieldCard.tsx'), 'utf8').includes('body-duty')).toBe(false)
  expect(fields).toMatch(/bodyFieldMarks/)
  expect(fields.includes('body-kicker')).toBe(false)
  expect(fields.includes('fieldChromeLabel')).toBe(false)
  expect(fields.includes('paragraphChrome')).toBe(false)
  expect(fields.includes('headingClusterRoles')).toBe(false)
  expect(fields).toMatch(/r\$\{i\}l/)
  expect(fields).toMatch(/r\$\{i\}r/)
  expect(fields).toMatch(/\$\{at\}\.cost/)
  expect(fields.includes('blockLabel')).toBe(false)
  expect(fields).toMatch(/onFigure/)
  expect(fields).toMatch(/copy\.blockUi\.caption/)
  expect(copyZh.blockUi.caption).toBe('图注')
  expect(fields).toMatch(/insertAfterBodySlot/)
  expect(fields).toMatch(/removeBodySlot/)
  expect(fields).toMatch(/'structure'/)
  expect(page).toMatch(/undoDocEdit/)
  expect(page).toMatch(/closeEditGroup/)
  expect(page).toMatch(/isUndoKey/)
  expect(page).toMatch(/restoreFocusRef/)
  const held = page.slice(page.indexOf('先把上沿那一块'), page.indexOf('预览 HTML 在同一次提交里换掉'))
  expect(held).toMatch(/restoreShipScroll\(hold\)/)
  expect(held).toMatch(/placeEdit\(root, anchor\)/)
  expect(held).toMatch(/reveal\(anchor, 'nearest'\)/)
  expect(held).toMatch(/\[draft, title, digest, remote, seek, docKey\]/)
  const adopt = page.slice(page.indexOf('function adopt'), page.indexOf('function mergeRemote'))
  expect(adopt).toMatch(/scrollHoldRef\.current = null/)
  expect(adopt.includes('pinShipScroll')).toBe(false)
  const receive = page.slice(page.indexOf('function mergeRemote'), page.indexOf('useEffect(() => {', page.indexOf('function mergeRemote')))
  expect(receive).toMatch(/mergeFields\(serverBaseRef\.current/)
  expect(receive).toMatch(/mergeBlocks\(serverBaseRef\.current\.blocks/)
  expect(receive.indexOf('pinShipScroll()')).toBeLessThan(receive.indexOf('setRemote({ ...next'))
  const docEditor = readFileSync(join(root, '../../web/src/editor/useDocEditor.ts'), 'utf8')
  const keepMine = docEditor.slice(docEditor.indexOf('keepMine:'), docEditor.indexOf('saveMeta,'))
  expect(keepMine.indexOf('save.resolveConflict(remote.revision, true)')).toBeGreaterThanOrEqual(0)
  expect(keepMine.indexOf('pinShipScroll()')).toBeLessThan(keepMine.indexOf('setRemote(null)'))
  expect(fields).toMatch(/data-keep/)
  expect(fields).toMatch(/keepId\(/)
  expect(page).toMatch(/keydown', onKey, true/)
  expect(page).toMatch(/DESK_MARK\.undo/)
  expect(page).toMatch(/DESK_MARK\.redo/)
  expect(page).toMatch(/label: copy\.wechat\.undo/)
  expect(page).toMatch(/label: copy\.wechat\.redo/)
  expect(page).toMatch(/aria-label=\{tool\.label\}/)
  expect(copyZh.wechat.undo).toBe('撤销')
  expect(copyZh.wechat.redo).toBe('重做')
  expect(page).toMatch(/ship-history/)
  const header = readFileSync(join(root, '../../web/src/desk/DocHeader.tsx'), 'utf8')
  const tools = header.slice(header.indexOf('const tools'), header.indexOf('const hold'))
  expect(tools.indexOf("key: 'undo'")).toBeLessThan(tools.indexOf("key: 'redo'"))
  const center = header.slice(header.indexOf('const center'), header.indexOf('const overflow'))
  expect(center.indexOf('historyTools')).toBeLessThan(center.indexOf('<SaveStatusLine'))
  expect(header).toMatch(/disabled=\{stage\.disabled && !saving\}/)
  expect(header.indexOf('ship-history')).toBeLessThan(header.indexOf('<PreviewToggle'))
  expect(fields).toMatch(/variant="ghost"/)
  expect(fields).toMatch(/function ToolMenuButton/)
  expect(fields).toMatch(/function ToolIconButton/)
  expect(fields).toMatch(/className="body-insert"/)
  expect(fields).toMatch(/variant="bareDanger"/)
  expect(fields).toMatch(/className="body-remove"/)
  expect(page.includes('PipelineSteps')).toBe(false)
  expect(page.includes('pane-label">发出')).toBe(false)
  expect(page.includes('<table')).toBe(false)
  expect(page).toMatch(/ship-input/)
  expect(page).toMatch(/name=\{copy\.field\.cover\}/)
  expect(page).toMatch(/lockReason=\{copy\.headLock\.cover\}/)
  expect(copyZh.field.cover).toBe('封面')
  expect(page.includes('ship-row-img')).toBe(false)
  expect(page.includes('ship-figure-stack')).toBe(false)
  expect(page.includes('连图贴进公众号')).toBe(false)
  expect(page.includes('请把正文连同配图一起贴进公众号')).toBe(false)
  expect(page).toMatch(/BodyCard name=\{copy\.field\.title\}/)
  expect(page).toMatch(/lockReason=\{copy\.headLock\.title\}/)
  expect(page).toMatch(/lockReason=\{copy\.headLock\.digest\}/)
  expect(copyZh.field.title).toBe('标题')
  expect(copyZh.field.digest).toBe('摘要')
  expect(fields).toMatch(/lockReason/)
  expect(page).toMatch(/idle=\{copy\.wechat\.copyFull\}/)
  const coverField = readFileSync(join(root, '../../web/src/components/ImageField.tsx'), 'utf8')
  expect(coverField).toMatch(/aria-label=\{copy\.imageEdit\.copy\}/)
  expect(page).toMatch(/onCopy=\{\(\) => copyImageUrl\(coverSrc, coverArt\)\}/)
  expect(copy).toMatch(/notifyCopied\(\)/)
  expect(copyZh.copied).toBe('已复制')
  expect(copyZh.wechat.copyFull).toBe('复制图文')
  expect(copyZh.imageEdit.copy).toBe('复制图')
  expect(page).toMatch(/MarkedField/)
  const marked = readFileSync(join(root, '../../web/src/editor/MarkedField.tsx'), 'utf8')
  expect(marked).toMatch(/<textarea/)
  expect(page).toMatch(/onBlur/)
  expect(page).toMatch(/ImageLightbox/)
  expect(readFileSync(join(root, '../../web/src/editor/WechatEditor.tsx'), 'utf8')).not.toContain('ZoomImg')
  expect(coverField).toMatch(/ZoomImg/)
  expect(fields).not.toContain('ZoomImg')
  expect(fields).toMatch(/onZoom/)
  const lightbox = readFileSync(join(root, '../../web/src/components/ImageLightbox.tsx'), 'utf8')
  expect(lightbox).toMatch(/<Dialog\.Root/)
  expect(lightbox).toMatch(/aria-modal="true"/)
  expect(lightbox).toMatch(/onClick=\{requestClose\}/)
  expect(lightbox).toMatch(/function ZoomImg/)
  expect(page).toMatch(/pane-doc-ship/)
  expect(page).toMatch(/ship-scroll/)
  expect(page).toMatch(/HEAD_TITLE/)
  expect(page).toMatch(/HEAD_DIGEST/)
  expect(page).toMatch(/HEAD_COVER/)
  expect(page).toMatch(/data-focused/)
  expect(page).toMatch(/readinessAnchor/)
  expect(page).toMatch(/scroller\.scrollTop \+= delta/)
  expect(page.includes('alignPreviewOffset')).toBe(false)
  expect(page.includes('preview-lead')).toBe(false)
  expect(page).toMatch(/seekPreview\(root, anchor, editRef\.current, true\)/)
  expect(page.includes('previewFallbackAnchor')).toBe(false)
  expect(page.includes('resolveEditAnchor')).toBe(false)
  expect(page.includes('paintTitle')).toBe(false)
  expect(page.includes('isBodyAnchor')).toBe(false)
  expect(lightbox.includes('preview?:')).toBe(false)
  expect(lightbox.includes('edit?:')).toBe(false)
  expect(page).toMatch(/feed-card/)
  expect(page).not.toMatch(/feed-subs|preview-stage-label/)
  expect(fields).toMatch(/data-edit/)
  expect(bodyList).toMatch(/fieldAnchor/)
  expect(fields).toMatch(/onCommitRef\.current\(focus\)/)
})
