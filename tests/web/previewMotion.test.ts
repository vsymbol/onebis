import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, expect } from 'vitest'

const root = dirname(fileURLToPath(import.meta.url))
const src = (file: string) => readFileSync(join(root, '../..', file), 'utf8')

test('预览场景过渡无超调，按距离分档并保留近距轻快节奏', () => {
  const base = src('web/src/styles/base.css')
  const theme = src('web/src/styles/theme.css')
  const sync = src('web/src/editor/previewSync.ts')
  const scenes = src('web/src/editor/PreviewScenes.tsx')

  // 过渡曲线统一零超调：近距 320ms 光学减速，远距 440ms 缓入缓出，退场与入场分开计时。
  expect(base).not.toContain('cubic-bezier(0.2, 1.06, 0.32, 1)')
  expect(theme).toMatch(/--duration-morph:\s*320ms;/)
  expect(theme).toMatch(/--duration-morph-far:\s*440ms;/)
  expect(theme).toMatch(/--duration-exit:\s*110ms;/)
  expect(theme).toMatch(/--delay-enter:\s*80ms;/)
  expect(theme).toMatch(/--duration-enter:\s*220ms;/)
  expect(theme).toMatch(/--delay-enter-far:\s*120ms;/)
  expect(theme).toMatch(/--duration-enter-far:\s*240ms;/)
  expect(theme).toMatch(/--ease-morph-far:\s*cubic-bezier\(0\.25, 0\.1, 0\.25, 1\);/)
  expect(base).toMatch(/\.is-preview-morph\[data-preview-tier='far'\]\s*\{[^}]*--preview-morph-duration: var\(--duration-morph-far\);[^}]*--preview-morph-ease: var\(--ease-morph-far\);/)
  expect(base).toMatch(/\.is-preview-morph\.is-preview-vt-scope::view-transition-old\(root\)\s*\{\s*animation: preview-fade-out var\(--duration-exit\) var\(--ease-exit\) both;/)
  expect(base).toMatch(/\.is-preview-morph\.is-preview-vt-scope::view-transition-new\(root\)\s*\{\s*animation: preview-fade-in var\(--preview-enter-duration\) var\(--ease-effect\) var\(--preview-enter-delay\) both;/)
  // 根快照只做原地透明度淡出/淡入，不能再对整片预览内容做 scale 或 translate（会呈现缩小再弹大）。
  expect(base).not.toContain('preview-scene-out')
  expect(base).not.toContain('preview-scene-in')
  expect(base).not.toContain('--preview-scene-dir')
  expect(base).not.toMatch(/\.is-preview-morph\.is-preview-vt-scope::view-transition-(old|new)\(root\)\s*\{[^}]*transform:/)
  expect(theme).not.toMatch(/--preview-scene-(out|in)-scale|--preview-scene-shift/)
  // 预览过渡只作用于预览滚动容器，不能再启动文档级快照。
  expect(base).not.toMatch(/html\.is-preview-morph/)
  expect(sync).toContain('type ScopedViewTransition')
  expect(sync).toContain('start.call(scroller, () => {')
  expect(sync).not.toContain('document.startViewTransition')
  expect(sync).toContain("scroller.classList.add('is-preview-vt-scope', 'is-preview-morph')")
  expect(sync).toContain("scroller.setAttribute(name, value)")
  expect(sync).not.toContain('document.documentElement.classList')
  expect(sync).not.toContain("html.classList")
  expect(sync).toContain("styleProp(surface, 'max-height', surfaceHeight)")
  expect(sync).toContain('playSceneFallback(scene, direction)')
  expect(sync).toContain("duration: motionMs('--duration-enter', 220)")
  expect(sync).toContain("easing: motionToken('--ease-effect') || 'cubic-bezier(0.22, 1, 0.36, 1)'")
  // 过渡被中止时，降级动画仍属于本次变形：morph 状态要等过渡和降级动画都结束再清理。
  expect(sync).toContain('return playSceneFallback(scroller.querySelector<HTMLElement>(\'.preview-scene\') ?? scene, direction)?.finished')
  expect(sync).toContain('Promise.allSettled([fallback, transition.finished]).then(clear)')
  expect(scenes).toMatch(/morphPreview\([\s\S]*?to < from \? 'back' : 'forward', next\)/)
  expect(scenes).toContain('pendingRef')
  expect(scenes).toContain('busyRef')
  expect(scenes).toContain('.finally(() =>')
  expect(base).toMatch(/\.is-preview-morph\.is-preview-vt-scope::view-transition-group\(root\)\s*\{\s*animation: none;\s*z-index: 0;/)
  // children 容器不单独建合成层；根内容夹在容器层(0)与角色层(2)之间，避免容器层盖住根快照正文。
  expect(base).toMatch(/\.is-preview-morph\.is-preview-vt-scope::view-transition-group-children\(root\)\s*\{\s*animation: none;\s*\}/)
  expect(base).not.toMatch(/\.is-preview-morph\.is-preview-vt-scope::view-transition-group-children\(root\)\s*\{[^}]*z-index/)
  expect(base).toMatch(/\.is-preview-morph\.is-preview-vt-scope::view-transition-image-pair\(root\)\s*\{\s*z-index: 1;/)
  // 滚动容器底色由作用域底色承接，不进入根快照，避免不透明底在交错层级里盖住容器层。
  expect(base).toMatch(/\.is-preview-morph\.is-preview-vt-scope::view-transition\s*\{\s*\/\*[\s\S]*?\*\/\s*zoom: var\(--preview-vt-zoom, 1\);\s*background-color: var\(--preview-vt-bg, transparent\);/)
  // 设备外框 CSS zoom 小于 1 时，Chromium 会把外框 zoom 再乘进元素级过渡伪树，快照整体偏小并在结束时跳大。
  expect(sync).toContain('const deviceScale = previewScrollScale(scroller)')
  expect(sync).toContain("styleProp(scroller, '--preview-vt-zoom', String(1 / deviceScale))")
  expect(sync).not.toContain('ROLE_FALLBACK_ANCHORS')
  expect(sync).not.toContain('data-preview-cover-from')
  expect(sync).toContain("styleProp(scroller, 'background-color', 'transparent')")
  expect(sync).toContain("styleProp(scroller, '--preview-vt-bg', getComputedStyle(scroller).backgroundColor)")
  expect(sync).toContain("scroller.style.removeProperty('background-color')")
  // 旧场景已经滚离顶部时，具名角色的快照盒子会落在屏幕外；此时只做视口交叉淡化，不建共享角色。
  expect(sync).toContain('const scrolledSource = scroller.scrollTop > 4')
  expect(sync).toContain('const allowedRoles = scrolledSource ? [] : previewRolesFor(platform, fromName, toName)')
  expect(sync).toContain("setAttr('data-preview-mode', scrolledSource ? 'crossfade' : 'morph')")
  expect(sync).toMatch(/const nextRoles = scrolledSource\s*\?\s*\[\]\s*:\s*previewRolesFor\(/)
})

test('共享角色覆盖容器、身份、元信息、媒体与正文，每组 3–5 个', () => {
  const sync = src('web/src/editor/previewSync.ts')
  const preview = src('src/core/preview.ts')
  const blockDefs = src('src/core/blocks.ts')
  const reader = src('web/src/editor/ReaderPreview.tsx')
  const article = src('web/src/editor/PreviewArticle.tsx')
  const post = src('web/src/editor/PostPreview.tsx')
  const outbox = src('web/src/editor/OutboxPreview.tsx')
  const block = src('web/src/editor/BlockPlatformPreview.tsx')
  const film = src('web/src/pages/DouyinDesk.tsx')

  // 角色常量与过渡引擎。
  for (const role of ['surface', 'cover', 'title', 'avatar', 'author', 'meta', 'digest', 'body']) {
    expect(blockDefs).toMatch(new RegExp(`${role}: '${role}'`))
  }
  expect(preview).toMatch(/PREVIEW_FAR_DISTANCE = 180/)
  expect(sync).toContain('ROLE_VIEW_NAME')
  expect(sync).toContain("surface: 'preview-surface'")
  expect(sync).toContain("title: 'preview-title'")
  expect(sync).toContain("cover: 'preview-cover'")
  expect(sync).toContain("avatar: 'preview-avatar'")
  expect(sync).toContain("author: 'preview-author'")
  expect(sync).toContain("meta: 'preview-meta'")
  expect(sync).toContain("digest: 'preview-digest'")
  expect(sync).toContain("body: 'preview-body'")
  expect(sync).toContain('const oldCenters = captureCenters(oldCandidates, scroller)')
  expect(sync).toContain('travelDistance(oldCenters, newCandidates)')
  expect(sync).toContain("setAttr('data-preview-tier', travel > PREVIEW_FAR_DISTANCE ? 'far' : 'near')")
  expect(sync).toContain('roleCandidates(scene, allowedRoles)')
  expect(sync).toContain('previewRolesFor(platform, fromName, toName)')

  // 微信配对：主页↔正文保留车身容器/封面/标题 3 个；其余配对 3–5 个，轨迹相反的账号名与日期不硬连。
  expect(preview).toContain("'home|messages': ['surface', 'avatar', 'author', 'cover', 'title']")
  expect(preview).toContain("'body|home': ['surface', 'cover', 'title']")
  expect(preview).toContain("'body|messages': ['surface', 'cover', 'title']")
  expect(preview).toContain("'body|share': ['surface', 'cover', 'title', 'author', 'digest']")
  for (const row of ["'messages|share': ['surface', 'cover', 'title', 'digest']", "'home|share': ['surface', 'cover', 'title', 'digest']"]) expect(preview).toContain(row)

  // 其余平台按形态覆盖，每组 4–5 个角色。
  for (const row of [
    "xiaohongshu: ['surface', 'cover', 'title', 'avatar', 'author']",
    "'wechat-pic': ['surface', 'cover', 'title', 'avatar', 'author']",
    "x: ['surface', 'body', 'avatar', 'author', 'meta']",
    "weibo: ['surface', 'body', 'avatar', 'author', 'meta']",
    "threads: ['surface', 'body', 'avatar', 'author', 'meta']",
    "bluesky: ['surface', 'body', 'avatar', 'author', 'meta']",
    "mastodon: ['surface', 'body', 'avatar', 'author', 'meta']",
    "jike: ['surface', 'body', 'avatar', 'author', 'meta']",
    "zhihu: ['surface', 'cover', 'title', 'avatar', 'author']",
    "sspai: ['surface', 'cover', 'title', 'avatar', 'author']",
    "juejin: ['surface', 'cover', 'title', 'digest', 'author']",
    "appinn: ['surface', 'cover', 'title', 'digest', 'meta']",
    "v2ex: ['surface', 'title', 'avatar', 'author', 'meta']",
    "douyin: ['surface', 'avatar', 'author', 'body']",
    "'wechat-channels': ['surface', 'avatar', 'author', 'body']",
  ]) expect(preview).toContain(row)

  // 样式：容器层圆角过渡、分层 z-index、各角色同名单侧淡入淡出。
  const base = src('web/src/styles/base.css')
  const follow = src('web/src/editor/usePreviewFollow.ts')
  // 封面从正文大图切到转发卡片缩略图时先退场、后半段再淡入；摘要等标题落位后再淡入。
  expect(sync).toContain("setAttr('data-preview-cover-to', toName === 'share' ? 'thumb' : 'banner')")
  expect(base).toMatch(/\.is-preview-morph\[data-preview-cover-to='thumb'\]\.is-preview-vt-scope::view-transition-old\(preview-cover\)\s*\{\s*animation: preview-fade-out calc\(var\(--preview-morph-duration\) \* \.7\) linear both;/)
  expect(base).toMatch(/\.is-preview-morph\[data-preview-cover-to='thumb'\]\.is-preview-vt-scope::view-transition-new\(preview-cover\)\s*\{\s*animation: preview-fade-in calc\(var\(--preview-morph-duration\) \* \.5\) linear calc\(var\(--preview-morph-duration\) \* \.5\) both;/)
  const digestEnter = base.lastIndexOf(".is-preview-morph[data-preview-enter~='preview-digest'].is-preview-vt-scope::view-transition-new(preview-digest)")
  expect(digestEnter).toBeGreaterThan(-1)
  expect(base.slice(digestEnter, digestEnter + 320)).toContain('var(--preview-enter-duration) var(--preview-morph-ease) var(--preview-enter-delay) both')
  const digestShare = base.lastIndexOf(".is-preview-morph[data-preview-cover-to='thumb'][data-preview-enter~='preview-digest'].is-preview-vt-scope::view-transition-new(preview-digest)")
  expect(digestShare).toBeGreaterThan(-1)
  expect(base.slice(digestShare, digestShare + 340)).toContain('calc(var(--preview-morph-duration) * .6) both')
  // 页面首次打开不自动把预览滚到标题，保持场景从顶部开始。
  expect(follow).toContain('let firstObservation = true')
  expect(follow).toMatch(/if \(firstObservation\) \{\s*firstObservation = false\s*return\s*\}/)
  expect(follow).not.toMatch(/const observer = new IntersectionObserver\(\(entries\) => \{\s*if \(entries\.some/)
  expect(base).toMatch(/\.is-preview-morph\.is-preview-vt-scope::view-transition-group\(preview-surface\)\s*\{\s*z-index: 0;/)
  expect(base).toMatch(/\.is-preview-morph\.is-preview-vt-scope::view-transition-image-pair\(preview-surface\)\s*\{\s*animation: preview-surface-shape/)
  expect(base).toContain(".is-preview-morph[data-preview-dir='back'].is-preview-vt-scope::view-transition-image-pair(preview-surface)")
  for (const role of ['surface', 'title', 'cover', 'avatar', 'author', 'meta', 'digest', 'body']) {
    expect(base).toContain(`.is-preview-morph[data-preview-exit~='preview-${role}'].is-preview-vt-scope::view-transition-old(preview-${role})`)
    expect(base).toContain(`.is-preview-morph[data-preview-enter~='preview-${role}'].is-preview-vt-scope::view-transition-new(preview-${role})`)
  }
  const css = src('web/src/styles/components.css')
  expect(css).toMatch(/\.preview-surface-host\s*\{[^}]*position: relative;[^}]*isolation: isolate;/)
  // 转发卡片保留与正文封面相差一个间距的顶部留白，避免贴住切换条并把正文↔转发卡片留在近距档。
  expect(css).toMatch(/\.device-phone \.preview-stage:has\(> \.share-card\)\s*\{\s*padding-top: --spacing\(23\);/)
  expect(css).toMatch(/\.preview-surface-layer\s*\{[^}]*position: absolute;[^}]*inset: 0;[^}]*z-index: -1;/)

  // 各预览组件真实标记角色与容器层。
  expect(reader).toContain('preview-surface-layer')
  expect(reader).toContain('data-preview-scene="body"')
  expect(reader).toContain('data-preview-role={PREVIEW_ROLE.meta}')
  expect(reader).toContain('data-preview-role={PREVIEW_ROLE.digest}')
  expect(reader).toContain('cover={coverUrl ?')
  expect(article).toContain('cover?: ReactNode')
  expect(article).toContain('data-preview-role={PREVIEW_ROLE.title}')
  expect(post).toContain('previewRole?: boolean')
  expect(post).toContain('const role = previewRole ? PREVIEW_ROLE.avatar : undefined')
  expect(post).toContain('data-preview-role={imageIndex === 0 ? PREVIEW_ROLE.cover : undefined}')
  expect(outbox).toContain('preview-surface-layer')
  expect(outbox).toContain('data-preview-role={PREVIEW_ROLE.body}')
  expect(outbox).toContain('previewRole={index === 0}')
  expect(block).toContain('preview-surface-layer')
  expect(block).toContain('data-preview-role={PREVIEW_ROLE.meta}')
  expect(block.match(/data-preview-role=\{PREVIEW_ROLE\.digest\}/g)).toHaveLength(2)
  const blocks = src('src/core/blocks.ts')
  const desk = src('web/src/pages/OutboxDesk.tsx')
  expect(blocks).toContain('leadRole?: PreviewRole')
  expect(blocks).toContain('figureRole?: PreviewRole')
  expect(blocks).toContain('data-preview-role="${leadRole}"')
  expect(blocks).toContain('data-preview-role="${figureRole}"')
  expect(block).toContain('export function previewCoverFromFirstFigure')
  expect(block).toContain('const coverFromFigure = previewCoverFromFirstFigure(line, meta.coverFile)')
  expect(block).toContain('line === \'juejin\' && cover && !coverFromFigure ? <CoverImage')
  expect(desk).toContain('const previewRoles = previewRolesFor(line)')
  expect(desk).toContain('previewRoles.includes(PREVIEW_ROLE.digest)')
  expect(desk).toContain('previewRoles.includes(PREVIEW_ROLE.cover) && previewCoverFromFirstFigure(line, doc.meta.coverFile)')
  expect(desk).toContain('{ leadRole, figureRole }')
  // 短帖正文下方的时间在详情里同样承担元信息角色，跨场景才能连续归位。
  expect(outbox).toContain('<time data-preview-role={PREVIEW_ROLE.meta}>{time}</time>')
  expect(film).toContain('preview-surface-layer')
  expect(film).toContain('data-preview-role={PREVIEW_ROLE.body}')
})

test('浏览器预览与手机预览共用滚动容器和元素级过渡作用域', () => {
  const frame = src('web/src/editor/PreviewFrame.tsx')
  const scenes = src('web/src/editor/PreviewScenes.tsx')
  const sync = src('web/src/editor/previewSync.ts')
  const css = src('web/src/styles/components.css')
  const web = src('web/src/styles/preview-web-platforms.css')

  // 浏览器外框里 .device-screen 只负责裁切，滚动与 View Transition 作用域统一落到 .device-screen-content。
  expect(frame).toContain('<div className="device-screen" id="desk-preview-screen">')
  // 手机和浏览器分支共用同一份屏幕内容与常驻聚焦层，不在两处重复拼装。
  expect(frame).toMatch(/const screenContent = \(\s*<div className="device-screen-content">\s*\{screen\}\s*<div className="preview-focus-layer" aria-hidden \/>\s*<\/div>\s*\)/)
  expect(frame.match(/\{screenContent\}/g)).toHaveLength(2)
  expect(css).toMatch(/\.device-browser \.device-screen\s*\{[^}]*display: flex;[^}]*flex-direction: column;[^}]*overflow: hidden;/)
  expect(scenes).not.toContain(".device-screen-content, .device-screen")
  expect(sync).not.toContain("closest('.device-screen-content') ?? scene?.closest('.device-screen')")
  expect(sync).not.toContain("closest('.device-screen-content') ?? target.closest('.device-screen')")
  // 网页列表靠边框成立的卡片把边框交给预览容器快照，过渡中不再先隐藏再补线。
  expect(web).toMatch(/\.is-preview-morph \.outbox-block-preview\.platform-sspai\.is-feed > \.preview-surface-layer\s*\{\s*border: 1px solid #f0f0f3;/)
  expect(web).toMatch(/\.is-preview-morph \.outbox-block-preview\.platform-appinn\.is-feed > \.preview-surface-layer\s*\{\s*border-bottom: 1px solid var\(--preview-line\);/)
})

test('场景切换条与过渡清理保持可重复', () => {
  const sync = src('web/src/editor/previewSync.ts')
  expect(sync).toContain('activeMorphCleanup?.()')
  expect(sync).toContain('restoreStyles()')
  expect(sync).toContain('restoreAttrs()')
  expect(sync).toContain("scroller.classList.remove('is-preview-morph')")
  expect(sync).not.toContain("html.classList")
})
