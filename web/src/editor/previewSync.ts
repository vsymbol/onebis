import { flushSync } from 'react-dom'
import { PREVIEW_FAR_DISTANCE, previewRolesFor, type PreviewRole } from '../../../src/core/preview.ts'
import { scrollTargetToStart } from '../lib/anchorScroll.ts'

const PREVIEW_HOST = '.phone-body, .outbox-block-body, .phone, .preview-stage, .pane-preview'

/**
 * 场景切换时连续变形的共享角色。角色由组件统一用 data-preview-role 标记。
 * 每个平台按一次配对最多共享 5 个角色，只连接轨迹同向、不会互相横穿的部位。
 */
const ROLE_VIEW_NAME: Record<PreviewRole, string> = {
  surface: 'preview-surface',
  cover: 'preview-cover',
  title: 'preview-title',
  avatar: 'preview-avatar',
  author: 'preview-author',
  meta: 'preview-meta',
  digest: 'preview-digest',
  body: 'preview-body',
}

function sceneName(scene: HTMLElement): string {
  const holder = scene.matches('[data-preview-scene]') ? scene : scene.querySelector<HTMLElement>('[data-preview-scene]')
  return holder?.dataset.previewScene ?? ''
}

function platformName(scene: HTMLElement): string {
  const holder = scene.matches('[data-platform]') ? scene : scene.querySelector<HTMLElement>('[data-platform]')
  return holder?.dataset.platform ?? ''
}

let activeMorphCleanup: (() => void) | null = null

let scrollToken = 0
let scrollClock: HTMLElement | null = null
let followHeld = 0
let seekBlocked = 0

/** 两帧后再放开。目录跳转留出光学曲线；右栏点选则等到中栏对齐结束再调用。 */
function releaseOnNextFrames(drop: () => void): () => void {
  let released = false
  return () => {
    if (released) return
    released = true
    requestAnimationFrame(() => {
      requestAnimationFrame(drop)
    })
  }
}

/** 目录和检查刚把中栏滚到字段。紧接着的右栏定位要按光学曲线走，这次中栏滚动不改成即时跟随。 */
function holdPreviewFollow(): void {
  followHeld += 1
  releaseOnNextFrames(() => {
    followHeld -= 1
  })()
}

/**
 * 从右栏点进来时，中栏这次滚动不要带动右栏，聚焦也不要再把右栏追过去。
 * 调用方在对齐结束后调用返回的函数，两帧后再恢复跟随。
 */
function holdPreviewSync(): () => void {
  followHeld += 1
  seekBlocked += 1
  scrollToken += 1
  return () => {
    followHeld -= 1
    seekBlocked -= 1
  }
}

export function holdPreviewPosition(): () => void {
  return releaseOnNextFrames(holdPreviewSync())
}

function motionToken(name: string): string {
  return getComputedStyle(document.documentElement).getPropertyValue(name).trim()
}

/** 构建后的时长令牌可能是 `.18s` 或 `180ms`，统一换算成毫秒。 */
function motionMs(name: string, fallback: number): number {
  const raw = motionToken(name)
  const value = Number.parseFloat(raw)
  if (!Number.isFinite(value) || value <= 0) return fallback
  return raw.endsWith('s') && !raw.endsWith('ms') ? value * 1000 : value
}

/** scrollTop 不能直接做动画。用一段不可见的动画读出光学曲线的进度，再写滚动位置。 */
function easePreviewScroll(scroller: HTMLElement, target: number) {
  const token = scrollToken
  const start = scroller.scrollTop
  const distance = target - start
  if (Math.abs(distance) < 1) return
  if (!scrollClock) {
    scrollClock = document.createElement('div')
    scrollClock.setAttribute('aria-hidden', 'true')
    scrollClock.style.cssText = 'position:fixed;width:0;height:0;overflow:hidden;pointer-events:none'
    document.body.append(scrollClock)
  }
  for (const running of scrollClock.getAnimations()) running.cancel()
  const duration = motionMs('--duration-sync', 180)
  const easing = motionToken('--ease-effect') || 'ease-out'
  const anim = scrollClock.animate([{ opacity: 0 }, { opacity: 1 }], { duration, easing, fill: 'forwards' })
  const step = () => {
    if (token !== scrollToken) return
    const progress = anim.effect?.getComputedTiming().progress
    // 动画还没给出进度时不能当成已经走完，否则目录跳转会在第一帧跳到底。
    if (typeof progress !== 'number') {
      if (anim.playState === 'finished') scroller.scrollTop = target
      else requestAnimationFrame(step)
      return
    }
    scroller.scrollTop = start + distance * progress
    if (progress < 1 && anim.playState === 'running') requestAnimationFrame(step)
  }
  requestAnimationFrame(step)
}

type PreviewDirection = 'forward' | 'back'

type RoleCandidates = Map<PreviewRole, HTMLElement>

function firstShown(scene: HTMLElement, selector: string): HTMLElement | null {
  const hits = [...scene.querySelectorAll<HTMLElement>(selector)]
  return hits.find((el) => shown(el)) ?? null
}

function roleCandidates(scene: HTMLElement, roles: readonly PreviewRole[]): RoleCandidates {
  const found: RoleCandidates = new Map()
  for (const role of roles) {
    const hit = firstShown(scene, `[data-preview-role="${role}"]`)
    if (!hit) continue
    let visual: HTMLElement = hit
    if (role === 'cover' && !(hit instanceof HTMLImageElement)) {
      const img = hit.querySelector<HTMLImageElement>('img')
      if (img && shown(img)) visual = img
    }
    found.set(role, visual)
  }
  return found
}

function centerOf(el: HTMLElement): { x: number; y: number } {
  const box = el.getBoundingClientRect()
  return { x: box.left + box.width / 2, y: box.top + box.height / 2 }
}

/**
 * 用共享角色的中心位移判断近距/远距：旧场景位置必须在 DOM 换掉之前取，否则会读到脱离文档的零矩形；
 * 纵向换算回场景内容坐标，避免旧场景滚动位置把本来同向的近距切换误判成远距。
 */
function captureCenters(
  candidates: RoleCandidates,
  scroller: HTMLElement,
): Map<PreviewRole, { x: number; y: number }> {
  const scrollTop = scroller.scrollTop
  const centers = new Map<PreviewRole, { x: number; y: number }>()
  for (const [role, el] of candidates) {
    if (role === 'surface') continue
    const center = centerOf(el)
    centers.set(role, { x: center.x, y: center.y + scrollTop })
  }
  return centers
}

function travelDistance(
  oldCenters: Map<PreviewRole, { x: number; y: number }>,
  newCandidates: RoleCandidates,
): number {
  let max = 0
  for (const [role, a] of oldCenters) {
    const newEl = newCandidates.get(role)
    if (!newEl) continue
    const b = centerOf(newEl)
    max = Math.max(max, Math.hypot(a.x - b.x, a.y - b.y))
  }
  return max
}

function playSceneFallback(scene: HTMLElement, direction: PreviewDirection) {
  if (typeof scene.animate !== 'function') return undefined
  const offset = direction === 'back' ? -10 : 10
  return scene.animate(
    [
      { opacity: 0.4, transform: `translateX(${offset}px)` },
      { opacity: 1, transform: 'translateX(0)' },
    ],
    {
      duration: motionMs('--duration-enter', 220),
      easing: motionToken('--ease-effect') || 'cubic-bezier(0.22, 1, 0.36, 1)',
    },
  )
}

/**
 * 屏幕里的场景切换。过渡作用域挂在屏幕的滚动容器上（Element.startViewTransition）：
 * 只捕获预览视口内的子树，外框、切换条和编辑器其他区域不拍快照、不暂停渲染。
 * 作用域根节点负责旧场景淡出、新场景淡入并沿切换方向轻移入位；
 * 容器、标题、封面、头像、账号名、日期、摘要和正文按平台配对表共享同名，
 * 由视图过渡连续变形归位；只在一端出现时淡入或淡出。
 * 共享角色最大位移超过阈值时切换到远距档（440ms 缓入缓出），所有曲线都无超调。
 * 浏览器没有元素级视图过渡时，新场景在预览区内做一次轻微淡入上移。
 */
export function morphPreview(
  root: Element | null | undefined,
  update: () => void,
  direction: PreviewDirection = 'forward',
  nextScene?: string,
): Promise<void> {
  const scene = root instanceof HTMLElement ? root : null
  const scroller = scene?.closest('.device-screen-content')
  const resetScroll = () => {
    if (scroller instanceof HTMLElement) scroller.scrollTop = 0
  }
  const releaseFollow = holdPreviewSync()
  // 连续切换场景时上一次过渡直接跳过，先把自己加的类名和内联样式清干净。
  activeMorphCleanup?.()
  type ScopedViewTransition = { startViewTransition?: (update: () => void) => ViewTransition }
  const scope = scroller instanceof HTMLElement ? scroller as HTMLElement & ScopedViewTransition : null
  const start = scope && typeof scope.startViewTransition === 'function' ? scope.startViewTransition : undefined
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!scene || !(scroller instanceof HTMLElement) || !start || reduced) {
    update()
    resetScroll()
    releaseFollow()
    if (scene && !start && !reduced) playSceneFallback(scene, direction)
    return Promise.resolve()
  }

  const styled = new Map<HTMLElement, Map<string, { value: string; priority: string }>>()
  const styleProp = (el: HTMLElement, prop: string, value: string) => {
    let props = styled.get(el)
    if (!props) {
      props = new Map()
      styled.set(el, props)
    }
    if (!props.has(prop)) props.set(prop, { value: el.style.getPropertyValue(prop), priority: el.style.getPropertyPriority(prop) })
    el.style.setProperty(prop, value)
  }
  const restoreStyles = () => {
    for (const [el, props] of styled) {
      for (const [prop, previous] of props) {
        if (previous.value) el.style.setProperty(prop, previous.value, previous.priority)
        else el.style.removeProperty(prop)
      }
    }
    styled.clear()
  }

  // 过渡状态只挂在预览滚动容器上，不修改 html/body，页面其他区域不参与样式失效或重绘。
  const previousAttrs = new Map<string, string | null>()
  const setAttr = (name: string, value: string) => {
    if (!previousAttrs.has(name)) previousAttrs.set(name, scroller.getAttribute(name))
    if (value) scroller.setAttribute(name, value)
    else scroller.removeAttribute(name)
  }
  const restoreAttrs = () => {
    for (const [name, value] of previousAttrs) {
      if (value === null) scroller.removeAttribute(name)
      else scroller.setAttribute(name, value)
    }
    previousAttrs.clear()
  }

  const fromName = sceneName(scene)
  const toName = nextScene ?? fromName
  const platform = platformName(scene)
  // 旧场景已经滚离顶部时，标题/封面等具名角色的快照盒子会落在视口上方（偏移等于 scrollTop），
  // 而新场景会重置到顶部；继续同名变形会把内容从屏幕外整段拖回来，末段再急促归位。
  // 这种源状态只对预览视口做原地交叉淡化，不建立共享角色。
  const scrolledSource = scroller.scrollTop > 4
  const allowedRoles = scrolledSource ? [] : previewRolesFor(platform, fromName, toName)
  const oldCandidates = roleCandidates(scene, allowedRoles)
  const oldCenters = captureCenters(oldCandidates, scroller)
  // 容器快照限制在预览视口内，不让整篇正文的滚动高度把过渡目标拉出屏幕。
  const surfaceHeight = `${scroller.clientHeight}px`
  const capSurface = (candidates: RoleCandidates) => {
    const surface = candidates.get('surface')
    if (surface) styleProp(surface, 'max-height', surfaceHeight)
  }
  for (const [role, el] of oldCandidates) styleProp(el, 'view-transition-name', ROLE_VIEW_NAME[role])
  capSurface(oldCandidates)
  // 容器自身底色不进入根快照：不透明底会压在容器层上方盖住卡片；改由作用域底色承接新场景底色。
  styleProp(scroller, 'background-color', 'transparent')
  // 手机外框用 CSS zoom 适配可用空间。Chromium 的元素级过渡伪树会把外框这层 zoom 再乘一次，
  // 快照整体比真实内容小一圈，过渡清理时跳回真实尺寸；把外框 zoom 交给伪树取倒数抵消。
  const deviceScale = previewScrollScale(scroller)
  if (Math.abs(deviceScale - 1) > 0.0001) styleProp(scroller, '--preview-vt-zoom', String(1 / deviceScale))
  const hadScopeClass = scroller.classList.contains('is-preview-vt-scope')
  const hadMorphClass = scroller.classList.contains('is-preview-morph')
  scroller.classList.add('is-preview-vt-scope', 'is-preview-morph')
  setAttr('data-preview-dir', direction)
  setAttr('data-preview-mode', scrolledSource ? 'crossfade' : 'morph')
  setAttr('data-preview-cover-to', toName === 'share' ? 'thumb' : 'banner')

  let settle!: () => void
  const done = new Promise<void>((resolve) => { settle = resolve })
  let cleared = false
  const clear = () => {
    if (cleared) return
    cleared = true
    if (activeMorphCleanup === clear) activeMorphCleanup = null
    restoreStyles()
    restoreAttrs()
    if (!hadScopeClass) scroller.classList.remove('is-preview-vt-scope')
    if (!hadMorphClass) scroller.classList.remove('is-preview-morph')
    releaseFollow()
    settle()
  }
  activeMorphCleanup = clear

  let ran = false
  try {
    const transition = start.call(scroller, () => {
      ran = true
      flushSync(update)
      resetScroll()
      // 新场景切换后的容器底色先按自然样式读取，再压回透明，避免底色进入新快照盖住容器层。
      scroller.style.removeProperty('background-color')
      styleProp(scroller, '--preview-vt-bg', getComputedStyle(scroller).backgroundColor)
      styleProp(scroller, 'background-color', 'transparent')
      const nextScene = scroller.querySelector<HTMLElement>('.preview-scene') ?? scene
      const nextName = sceneName(nextScene) || toName
      const nextRoles = scrolledSource
        ? []
        : previewRolesFor(platform || platformName(nextScene), fromName || sceneName(scene), nextName)
      const newCandidates = roleCandidates(nextScene, nextRoles)
      for (const [role, el] of newCandidates) styleProp(el, 'view-transition-name', ROLE_VIEW_NAME[role])
      capSurface(newCandidates)
      const enter = [...newCandidates.keys()].filter((role) => !oldCandidates.has(role)).map((role) => ROLE_VIEW_NAME[role])
      const exit = [...oldCandidates.keys()].filter((role) => !newCandidates.has(role)).map((role) => ROLE_VIEW_NAME[role])
      setAttr('data-preview-enter', enter.join(' '))
      setAttr('data-preview-exit', exit.join(' '))
      const travel = travelDistance(oldCenters, newCandidates)
      setAttr('data-preview-tier', travel > PREVIEW_FAR_DISTANCE ? 'far' : 'near')
    })
    // 元素级视图过渡在个别渲染环境里会被浏览器中止；此时 DOM 已落定，补一次预览区内的轻淡入。
    const fallback = transition.ready.then(undefined, () => {
      if (cleared || !ran) return
      return playSceneFallback(scroller.querySelector<HTMLElement>('.preview-scene') ?? scene, direction)?.finished
    })
    Promise.allSettled([fallback, transition.finished]).then(clear)
  } catch {
    clear()
    if (!ran) {
      update()
      resetScroll()
    }
  }
  return done
}

export function previewHits(root: ParentNode, anchor: string): HTMLElement[] {
  const hits: HTMLElement[] = []
  const name = CSS.escape(anchor)
  root.querySelectorAll(`[data-preview="${name}"]`).forEach((el) => {
    if (el instanceof HTMLElement) hits.push(el)
  })
  return hits
}

function shown(el: HTMLElement): boolean {
  return el.getClientRects().length > 0
}

function anchorsIn(brick: HTMLElement): string[] {
  const anchors: string[] = []
  const own = brick.getAttribute('data-edit')
  if (own) anchors.push(own)
  brick.querySelectorAll('[data-edit]').forEach((el) => {
    const anchor = el.getAttribute('data-edit')
    if (anchor) anchors.push(anchor)
  })
  return anchors
}

/** 同一块砖在预览里的外框。没有共同外框时，用第一个锚点。 */
function previewBrick(hits: HTMLElement[]): HTMLElement | null {
  const first = hits[0]
  if (!first) return null
  let current: HTMLElement | null = first
  while (current) {
    if (current.matches(PREVIEW_HOST)) break
    const box: HTMLElement = current
    if (hits.every((hit) => box.contains(hit))) return box
    current = box.parentElement
  }
  return first
}

function sourceBrick(field: HTMLElement): HTMLElement {
  // 分镜横条按每一镜对齐，整张分镜卡不当作一块砖。
  if (field.closest('.storyboard')) return field
  const card = field.closest('.body-card')
  if (!(card instanceof HTMLElement)) return field
  const view = field.closest('.ship-scroll')
  if (!(view instanceof HTMLElement)) return card
  // 卡片顶边还在编辑区里，对齐整块砖。顶边已经滚出去，对齐当前这一格。
  if (card.getBoundingClientRect().top >= view.getBoundingClientRect().top - 1) return card
  const row = field.closest('.body-block')
  return row instanceof HTMLElement ? row : field
}

function previewZoomOf(el: Element): number {
  const phone = el.closest('.device-phone')
  const zoom = phone ? Number.parseFloat(getComputedStyle(phone).zoom) : 1
  return Number.isFinite(zoom) && zoom > 0 ? zoom : 1
}

function previewScrollScale(scroller: HTMLElement): number {
  return previewZoomOf(scroller)
}

function alignTops(scroller: HTMLElement, source: HTMLElement, target: HTMLElement, ease = false) {
  const sourceBox = source.getBoundingClientRect()
  const targetBox = target.getBoundingClientRect()
  const viewportHeight = scroller.getBoundingClientRect().height
  const bar = scroller.closest('.device-screen')?.querySelector<HTMLElement>(':scope > .device-switch') ?? null
  const switchBottom = bar instanceof HTMLElement ? bar.getBoundingClientRect().bottom : null
  // 场景切换盖住屏幕顶时，内容停在切换条下面。正文块始终按顶边对齐。
  // 配图这类普通字段高出屏幕、预览里的那一块又放得进画面时，顶边滚出上沿后停在画面上沿。
  const inBlock = source.matches('.body-card, .body-block')
  const holdsStill =
    !inBlock && switchBottom == null && targetBox.height <= viewportHeight + 1 && sourceBox.height > viewportHeight + 1
  const floor = holdsStill ? scroller.getBoundingClientRect().top : (switchBottom ?? sourceBox.top)
  const aligned = Math.max(sourceBox.top, floor)
  const delta = (targetBox.top - aligned) / previewScrollScale(scroller)
  if (Math.abs(delta) < 1) return
  // 超出正文两端时，浏览器把 scrollTop 停在边界。
  scrollToken += 1
  if (!ease || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    scroller.scrollTop += delta
    return
  }
  easePreviewScroll(scroller, scroller.scrollTop + delta)
}

/** 聚焦外框只描边不铺底：hits 记来源，外框挂在整块砖所在的父容器上，按砖里看得见的内容量出四边留白。 */
let markedFocus: HTMLElement[] = []
/** 当前带 data-focused-brick 状态的砖；外框观察器另记在 frameWatched。 */
let markedBrick: HTMLElement | null = null
/** 预览里当前聚焦状态的纯状态属性，只供逻辑和测试定位，不参与样式。 */
const FOCUSED_ATTR = 'data-focused'
const FOCUSED_BRICK_ATTR = 'data-focused-brick'
const FRAGMENT_LAYER_CLASS = 'preview-focus-layer'
const FRAGMENT_CLASS = 'scope-frame-fragment'

type PaintedSelection = {
  field: HTMLElement
  anchor: string
  hits: HTMLElement[]
}

// 连续改字时预览节点通常没变。每次重新查询、排序和增删 class 都会让一个输入任务
// 多出上百毫秒；按预览根保留上一次结果，节点被替换后再重来。
const paintedSelections = new WeakMap<HTMLElement, PaintedSelection>()

function sameElements(a: readonly HTMLElement[], b: readonly HTMLElement[]): boolean {
  return a.length === b.length && a.every((el, index) => el === b[index])
}

type FrameBox = { top: number; bottom: number; left: number; right: number }

/** 外框外沿到可见内容四边统一留 10 像素；含 2 像素描边后内侧到文字约 8 像素。 */
const FRAME_GAP = 10
const FRAME_VARS = ['--scope-frame-top', '--scope-frame-right', '--scope-frame-bottom', '--scope-frame-left'] as const
/** 在预览里自己画出可见面的元素。 */
const PAINTED_TAGS = new Set(['IMG', 'VIDEO', 'CANVAS', 'SVG', 'IFRAME', 'HR', 'TABLE', 'INPUT', 'TEXTAREA', 'SELECT'])

/** 颜色是否真正落笔（兼容 transparent 与 rgba/oklch 等带 alpha 的写法）。 */
function paints(color: string): boolean {
  if (!color || color === 'transparent') return false
  const func = /^rgba?\(([^)]+)\)$/.exec(color)
  if (func) {
    const parts = func[1].split(/[\s,/]+/).filter(Boolean)
    return parts.length < 4 || Number.parseFloat(parts[3]) > 0
  }
  const alpha = /\/\s*([\d.]+)(%?)\s*\)$/.exec(color)
  return !alpha || Number.parseFloat(alpha[1]) > 0
}

let frameHost: HTMLElement | null = null
let fragmentLayer: HTMLElement | null = null
let frameWatched: { brick: HTMLElement; host: HTMLElement; hits: readonly HTMLElement[] } | null = null
let frameRefresh = 0
let frameSizes: ResizeObserver | null = null
let frameMutations: MutationObserver | null = null

function clearFrameHost() {
  if (!frameHost) return
  frameHost.classList.remove('scope-frame-host')
  for (const name of FRAME_VARS) frameHost.style.removeProperty(name)
  frameHost = null
}

function clearFrameFragments() {
  fragmentLayer?.replaceChildren()
  fragmentLayer = null
}

function clearFocusFrame() {
  clearFrameHost()
  clearFrameFragments()
  frameSizes?.disconnect()
  frameMutations?.disconnect()
  frameWatched = null
  if (frameRefresh) window.cancelAnimationFrame(frameRefresh)
  frameRefresh = 0
}

function scheduleFrameFit() {
  if (frameRefresh) return
  frameRefresh = window.requestAnimationFrame(() => {
    frameRefresh = 0
    if (frameWatched?.brick.isConnected && frameWatched.hits.every((hit) => hit.isConnected)) {
      fitFocusFrame(frameWatched.brick, frameWatched.hits)
    }
  })
}

/**
 * 块级砖的外框不挂在砖自己身上：砖可能自带平台装饰伪元素（少数派引用块的竖线和引号）。
 * 把外框画在砖的父容器上，按砖里真正看得见的内容（文字行、配图、边框与伪元素装饰）算出一个包围盒，四边等距外扩。
 * 行内文字片段不走这里，由预览滚动容器里的聚焦层按实际文字行分片描边。
 */
function focusFrameHost(brick: HTMLElement): HTMLElement | null {
  const scroller = brick.closest('.device-screen-content')
  for (let host = brick.parentElement; host && host !== scroller && host !== brick.ownerDocument.body; host = host.parentElement) {
    const after = getComputedStyle(host, '::after').content
    if (after !== 'none' && after !== 'normal') continue
    const style = getComputedStyle(host)
    if (style.overflowX === 'visible' && style.overflowY === 'visible') return host
  }
  return null
}

/** 砖里看得见的内容的并集，用视口坐标表示。没有可见内容时返回 null。 */
function visibleBounds(brick: HTMLElement): FrameBox | null {
  const scale = previewZoomOf(brick)
  const doc = brick.ownerDocument
  const styles = new Map<Element, CSSStyleDeclaration>()
  const styleOf = (el: Element) => {
    let style = styles.get(el)
    if (!style) {
      style = getComputedStyle(el)
      styles.set(el, style)
    }
    return style
  }
  // 超出带 overflow 的祖先前只算看得见的部分（代码块横向滚动、按行截断的标题）。
  const clip = (from: Element, box: FrameBox): FrameBox | null => {
    const next = { ...box }
    for (let node: Element | null = from; node; node = node.parentElement) {
      const style = styleOf(node)
      if (style.overflowX !== 'visible' || style.overflowY !== 'visible') {
        const rect = node.getBoundingClientRect()
        if (style.overflowX !== 'visible') {
          next.left = Math.max(next.left, rect.left + (parseFloat(style.borderLeftWidth) || 0) * scale)
          next.right = Math.min(next.right, rect.right - (parseFloat(style.borderRightWidth) || 0) * scale)
        }
        if (style.overflowY !== 'visible') {
          next.top = Math.max(next.top, rect.top + (parseFloat(style.borderTopWidth) || 0) * scale)
          next.bottom = Math.min(next.bottom, rect.bottom - (parseFloat(style.borderBottomWidth) || 0) * scale)
        }
        if (next.right <= next.left || next.bottom <= next.top) return null
      }
      if (node === brick) break
    }
    return next
  }
  let bounds: FrameBox | null = null
  let leftEdge = Number.POSITIVE_INFINITY
  let rightEdge = Number.NEGATIVE_INFINITY
  const add = (from: Element, box: FrameBox) => {
    const clipped = clip(from, box)
    if (!clipped) return
    bounds = bounds
      ? {
          top: Math.min(bounds.top, clipped.top),
          bottom: Math.max(bounds.bottom, clipped.bottom),
          left: Math.min(bounds.left, clipped.left),
          right: Math.max(bounds.right, clipped.right),
        }
      : clipped
  }
  const addBorders = (el: Element, style: CSSStyleDeclaration, box: FrameBox) => {
    const top = (parseFloat(style.borderTopWidth) || 0) * scale
    const right = (parseFloat(style.borderRightWidth) || 0) * scale
    const bottom = (parseFloat(style.borderBottomWidth) || 0) * scale
    const left = (parseFloat(style.borderLeftWidth) || 0) * scale
    if (top > 0 && paints(style.borderTopColor)) add(el, { left: box.left, right: box.right, top: box.top, bottom: box.top + top })
    if (right > 0 && paints(style.borderRightColor)) add(el, { left: box.right - right, right: box.right, top: box.top, bottom: box.bottom })
    if (bottom > 0 && paints(style.borderBottomColor)) add(el, { left: box.left, right: box.right, top: box.bottom - bottom, bottom: box.bottom })
    if (left > 0 && paints(style.borderLeftColor)) add(el, { left: box.left, right: box.left + left, top: box.top, bottom: box.bottom })
  }
  const addPseudo = (el: Element, pseudo: '::before' | '::after') => {
    const style = getComputedStyle(el, pseudo)
    const content = style.content
    if (content === 'none' || content === 'normal' || style.display === 'none' || style.visibility === 'hidden') return
    const empty = content === '""' || content === "''"
    if (style.position === 'absolute' || style.position === 'fixed') {
      if (style.position === 'fixed') return
      let block: Element | null = el
      while (block && styleOf(block).position === 'static') block = block.parentElement
      if (!block) return
      const blockStyle = styleOf(block)
      const blockRect = block.getBoundingClientRect()
      const base = {
        left: blockRect.left + (parseFloat(blockStyle.borderLeftWidth) || 0) * scale,
        top: blockRect.top + (parseFloat(blockStyle.borderTopWidth) || 0) * scale,
        right: blockRect.right - (parseFloat(blockStyle.borderRightWidth) || 0) * scale,
        bottom: blockRect.bottom - (parseFloat(blockStyle.borderBottomWidth) || 0) * scale,
      }
      const px = (name: string) => {
        const value = Number.parseFloat(style.getPropertyValue(name))
        return Number.isFinite(value) ? value * scale : Number.NaN
      }
      const width = px('width')
      const height = px('height')
      const borderBox = style.boxSizing === 'border-box'
      const border = { l: px('border-left-width') || 0, r: px('border-right-width') || 0, t: px('border-top-width') || 0, b: px('border-bottom-width') || 0 }
      const padding = { l: px('padding-left') || 0, r: px('padding-right') || 0, t: px('padding-top') || 0, b: px('padding-bottom') || 0 }
      const boxW = Number.isFinite(width) ? width + (borderBox ? 0 : padding.l + padding.r + border.l + border.r) : Number.NaN
      const boxH = Number.isFinite(height) ? height + (borderBox ? 0 : padding.t + padding.b + border.t + border.b) : Number.NaN
      const left = px('left')
      const right = px('right')
      const top = px('top')
      const bottom = px('bottom')
      let x: number
      let w: number
      if (Number.isFinite(left)) {
        x = base.left + left
        w = Number.isFinite(boxW) ? boxW : Number.isFinite(right) ? base.right - right - x : Number.NaN
      } else if (Number.isFinite(right) && Number.isFinite(boxW)) {
        w = boxW
        x = base.right - right - w
      } else return
      let y: number
      let h: number
      if (Number.isFinite(top)) {
        y = base.top + top
        h = Number.isFinite(boxH) ? boxH : Number.isFinite(bottom) ? base.bottom - bottom - y : Number.NaN
      } else if (Number.isFinite(bottom) && Number.isFinite(boxH)) {
        h = boxH
        y = base.bottom - bottom - h
      } else return
      if (!(w > 0) || !(h > 0)) return
      const bgPaint = paints(style.backgroundColor) || style.backgroundImage !== 'none'
      if (empty && !bgPaint && border.l + border.r + border.t + border.b === 0) return
      const clipToken = style.backgroundClip.split(',')[0]?.trim()
      const contentClip = bgPaint && clipToken === 'content-box'
      const paddingClip = bgPaint && clipToken === 'padding-box'
      const x1 = x + (contentClip ? border.l + padding.l : paddingClip ? border.l : 0)
      const x2 = x + w - (contentClip ? border.r + padding.r : paddingClip ? border.r : 0)
      const y1 = y + (contentClip ? border.t + padding.t : paddingClip ? border.t : 0)
      const y2 = y + h - (contentClip ? border.b + padding.b : paddingClip ? border.b : 0)
      if (x2 > x1 && y2 > y1) add(block, { left: x1, right: x2, top: y1, bottom: y2 })
      return
    }
    if (empty) return
    // 在流里的伪元素（知乎列表用 table-cell 的 ::before 画序号）与文字同一行，只并入它的横向起点。
    const rect = el.getBoundingClientRect()
    const own = styleOf(el)
    if (pseudo === '::before') {
      leftEdge = Math.min(leftEdge, rect.left + ((parseFloat(own.borderLeftWidth) || 0) + (parseFloat(own.paddingLeft) || 0)) * scale)
    } else {
      rightEdge = Math.max(rightEdge, rect.right - ((parseFloat(own.borderRightWidth) || 0) + (parseFloat(own.paddingRight) || 0)) * scale)
    }
  }
  const elements: Element[] = [brick, ...brick.querySelectorAll('*')]
  for (const el of elements) {
    const style = styleOf(el)
    if (style.display === 'none' || style.visibility === 'hidden') continue
    const rect = el.getBoundingClientRect()
    const box = { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right }
    if (PAINTED_TAGS.has(el.tagName) || paints(style.backgroundColor) || style.backgroundImage !== 'none' || style.boxShadow !== 'none') {
      add(el, box)
    }
    addBorders(el, style, box)
    addPseudo(el, '::before')
    addPseudo(el, '::after')
    if (el.tagName === 'LI' && style.listStyleType !== 'none') {
      const edge = rect.left + (parseFloat(style.borderLeftWidth) || 0) * scale + (parseFloat(style.paddingLeft) || 0) * scale
      if (style.listStylePosition === 'inside') leftEdge = Math.min(leftEdge, edge)
      else leftEdge = Math.min(leftEdge, edge - (parseFloat(style.fontSize) || 16) * 1.4 * scale)
    }
  }
  const walker = doc.createTreeWalker(brick, NodeFilter.SHOW_TEXT)
  const range = doc.createRange()
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node as Text
    if (!text.data.trim()) continue
    const parent = text.parentElement
    if (!parent) continue
    const style = styleOf(parent)
    if (style.display === 'none' || style.visibility === 'hidden') continue
    range.selectNodeContents(text)
    for (const rect of range.getClientRects()) {
      if (rect.width > 0 && rect.height > 0) add(parent, { top: rect.top, bottom: rect.bottom, left: rect.left, right: rect.right })
    }
  }
  if (!bounds) return null
  const box: FrameBox = bounds
  if (leftEdge < Number.POSITIVE_INFINITY) box.left = Math.min(box.left, leftEdge)
  if (rightEdge > Number.NEGATIVE_INFINITY) box.right = Math.max(box.right, rightEdge)
  return box
}

function watchFrame(brick: HTMLElement, host: HTMLElement, hits: readonly HTMLElement[]) {
  if (frameWatched?.brick === brick && frameWatched.host === host && sameElements(frameWatched.hits, hits)) return
  frameSizes?.disconnect()
  frameMutations?.disconnect()
  frameWatched = { brick, host, hits }
  if (typeof ResizeObserver !== 'undefined') {
    frameSizes ??= new ResizeObserver(scheduleFrameFit)
    frameSizes.observe(brick)
    frameSizes.observe(host)
  }
  if (typeof MutationObserver !== 'undefined') {
    frameMutations ??= new MutationObserver(scheduleFrameFit)
    frameMutations.observe(brick, { childList: true, characterData: true, subtree: true })
  }
}

function inlineSelection(hits: readonly HTMLElement[]): boolean {
  return hits.length > 0 && hits.every((hit) => getComputedStyle(hit).display === 'inline')
}

/** 行内片段可能处在按行截断的段落里；只描看得见的那几行，被截掉的行不画到下面的内容上。 */
function inlineClipRect(hit: HTMLElement, host: HTMLElement, scale: number): FrameBox | null {
  let clip: FrameBox | null = null
  for (let node = hit.parentElement; node && node !== host; node = node.parentElement) {
    const style = getComputedStyle(node)
    if (style.overflowX === 'visible' && style.overflowY === 'visible') continue
    const rect = node.getBoundingClientRect()
    const left = style.overflowX === 'visible' ? Number.NEGATIVE_INFINITY : rect.left + (parseFloat(style.borderLeftWidth) || 0) * scale
    const right = style.overflowX === 'visible' ? Number.POSITIVE_INFINITY : rect.right - (parseFloat(style.borderRightWidth) || 0) * scale
    const top = style.overflowY === 'visible' ? Number.NEGATIVE_INFINITY : rect.top + (parseFloat(style.borderTopWidth) || 0) * scale
    const bottom = style.overflowY === 'visible' ? Number.POSITIVE_INFINITY : rect.bottom - (parseFloat(style.borderBottomWidth) || 0) * scale
    clip = clip
      ? { left: Math.max(clip.left, left), right: Math.min(clip.right, right), top: Math.max(clip.top, top), bottom: Math.min(clip.bottom, bottom) }
      : { left, right, top, bottom }
  }
  return clip
}

/** 行内文字跨行时没有单一矩形：把每个行盒按屏幕坐标放进滚动容器的聚焦层，外描边不再被段落的截断容器裁掉。 */
function drawInlineFragments(brick: HTMLElement, hits: readonly HTMLElement[]): boolean {
  const host = brick.closest<HTMLElement>('.device-screen-content')
  const layer = host?.querySelector<HTMLElement>(`:scope > .${FRAGMENT_LAYER_CLASS}`) ?? null
  if (!host || !layer) return false
  clearFrameHost()
  clearFrameFragments()
  fragmentLayer = layer
  const scale = previewZoomOf(brick)
  const layerRect = layer.getBoundingClientRect()
  for (const hit of hits) {
    const clip = inlineClipRect(hit, host, scale)
    for (const rect of hit.getClientRects()) {
      if (rect.width <= 0 || rect.height <= 0) continue
      let left = rect.left
      let top = rect.top
      let right = rect.right
      let bottom = rect.bottom
      if (clip) {
        left = Math.max(left, clip.left)
        top = Math.max(top, clip.top)
        right = Math.min(right, clip.right)
        bottom = Math.min(bottom, clip.bottom)
      }
      if (right - left < 1 || bottom - top < 1) continue
      const fragment = layer.ownerDocument.createElement('span')
      fragment.className = FRAGMENT_CLASS
      fragment.setAttribute('aria-hidden', 'true')
      fragment.style.left = `${Math.round(((left - layerRect.left) / scale) * 100) / 100}px`
      fragment.style.top = `${Math.round(((top - layerRect.top) / scale) * 100) / 100}px`
      fragment.style.width = `${Math.round(((right - left) / scale) * 100) / 100}px`
      fragment.style.height = `${Math.round(((bottom - top) / scale) * 100) / 100}px`
      layer.append(fragment)
    }
  }
  watchFrame(brick, host, hits)
  return true
}

function fitFocusFrame(brick: HTMLElement, hits: readonly HTMLElement[] = [brick]) {
  if (inlineSelection(hits)) {
    if (drawInlineFragments(brick, hits)) return
    clearFocusFrame()
    return
  }
  clearFrameFragments()
  clearFrameHost()
  const host = focusFrameHost(brick)
  if (!host) {
    clearFocusFrame()
    return
  }
  host.classList.add('scope-frame-host')
  frameHost = host
  const scale = previewZoomOf(brick)
  let bounds = visibleBounds(brick)
  if (!bounds) {
    const rect = brick.getBoundingClientRect()
    const style = getComputedStyle(brick)
    bounds = {
      left: rect.left + (parseFloat(style.borderLeftWidth) || 0) * scale,
      top: rect.top + (parseFloat(style.borderTopWidth) || 0) * scale,
      right: rect.right - (parseFloat(style.borderRightWidth) || 0) * scale,
      bottom: rect.bottom - (parseFloat(style.borderBottomWidth) || 0) * scale,
    }
  }
  const hostRect = host.getBoundingClientRect()
  const hostStyle = getComputedStyle(host)
  const padLeft = hostRect.left + (parseFloat(hostStyle.borderLeftWidth) || 0) * scale
  const padTop = hostRect.top + (parseFloat(hostStyle.borderTopWidth) || 0) * scale
  const padRight = hostRect.right - (parseFloat(hostStyle.borderRightWidth) || 0) * scale
  const padBottom = hostRect.bottom - (parseFloat(hostStyle.borderBottomWidth) || 0) * scale
  const gap = FRAME_GAP * scale
  const put = (name: (typeof FRAME_VARS)[number], value: number) => host.style.setProperty(name, `${Math.round(value * 100) / 100}px`)
  put('--scope-frame-top', (bounds.top - gap - padTop) / scale)
  put('--scope-frame-right', (padRight - bounds.right - gap) / scale)
  put('--scope-frame-bottom', (padBottom - bounds.bottom - gap) / scale)
  put('--scope-frame-left', (bounds.left - gap - padLeft) / scale)
  watchFrame(brick, host, [brick])
}

function markFocused(hits: HTMLElement[]) {
  for (const el of markedFocus) {
    if (!hits.includes(el)) el.removeAttribute(FOCUSED_ATTR)
  }
  for (const el of hits) el.setAttribute(FOCUSED_ATTR, '')
  markedFocus = hits
  const brick = previewBrick(hits)
  if (markedBrick && markedBrick !== brick) markedBrick.removeAttribute(FOCUSED_BRICK_ATTR)
  if (brick) {
    brick.setAttribute(FOCUSED_BRICK_ATTR, '')
    fitFocusFrame(brick, hits)
  } else {
    clearFocusFrame()
  }
  markedBrick = brick
}

function anchorsInPreview(preview: ParentNode, anchors: readonly string[]): HTMLElement[] {
  return anchors.flatMap((item) => previewHits(preview, item))
}

function selectionHits(root: ParentNode, field: HTMLElement): HTMLElement[] {
  const card = field.closest('.body-card')
  const anchor = field.getAttribute('data-edit') ?? ''
  // 只有一个锚点时，整块与当前格的查询结果相同，无需为判断 sourceBrick 强制布局。
  if (!(card instanceof HTMLElement) || card.querySelectorAll('[data-edit]').length === 1) {
    return anchorsInPreview(root, [anchor])
  }
  const source = sourceBrick(field)
  const useCard = source === card
  return anchorsInPreview(root, useCard ? anchorsIn(card) : [anchor])
}

function inDocumentOrder(hits: HTMLElement[]): HTMLElement[] {
  return [...hits].sort((a, b) => {
    if (a === b) return 0
    const pos = a.compareDocumentPosition(b)
    if (pos & Node.DOCUMENT_POSITION_FOLLOWING) return -1
    if (pos & Node.DOCUMENT_POSITION_PRECEDING) return 1
    return 0
  })
}

/** 撤掉右栏的聚焦外框，并作废失焦前排队的那次对齐，外框撤掉后不会被下一帧描回来。 */
export function clearPreviewSelection(previewRoot: HTMLElement, editRoot: ParentNode | null) {
  alignTicket += 1
  paintPreviewSelection(previewRoot, editRoot, '')
}

/**
 * 给中栏当前砖在右栏的对应文字描外框，只描边不铺底。
 * 一块砖有多段时，外框落在预览里包住这些段落的共同外框上。
 */
export function paintPreviewSelection(previewRoot: HTMLElement, editRoot: ParentNode | null, anchor: string) {
  const previous = paintedSelections.get(previewRoot)
  if (!anchor || !editRoot) {
    paintedSelections.delete(previewRoot)
    markFocused([])
    return
  }
  const field = editRoot.querySelector(`[data-edit="${CSS.escape(anchor)}"]`)
  if (!(field instanceof HTMLElement)) {
    paintedSelections.delete(previewRoot)
    markFocused([])
    return
  }
  // 连续改字不会替换预览节点。每次重新查询、排序和增删 class 会让一个输入任务
  // 多出上百毫秒；字段、锚点和节点连接关系都没变，且节点仍承载当前锚点时直接复用上一次的命中集合。
  const canReuse = previous?.field === field && previous.anchor === anchor &&
    previous.hits.every((el) => el.isConnected && el.getAttribute('data-preview') === anchor)
  const hits = canReuse ? previous.hits : inDocumentOrder(selectionHits(previewRoot, field).filter((el) => el.isConnected))
  const unchanged = canReuse || (previous?.field === field && previous.anchor === anchor && sameElements(previous.hits, hits))
  if (unchanged) return
  markFocused(hits)
  paintedSelections.set(previewRoot, { field, anchor, hits })
  const selection = previewRoot.ownerDocument.getSelection()
  const pane = previewRoot.closest('.pane-preview') ?? previewRoot
  if (selection?.anchorNode && pane.contains(selection.anchorNode)) selection.removeAllRanges()
}

function fieldsIn(scroller: HTMLElement): HTMLElement[] {
  return [...scroller.querySelectorAll('[data-edit]')].filter((el): el is HTMLElement => el instanceof HTMLElement && shown(el))
}

/** 起始边压住的元素；起始边处于空白时，取可见范围内的下一个元素。 */
function elementAtEdge(elements: readonly HTMLElement[], edge: number, visibleEnd: number, axis: 'top' | 'left'): HTMLElement | null {
  let hit: HTMLElement | null = null
  for (const element of elements) {
    const box = element.getBoundingClientRect()
    const start = axis === 'top' ? box.top : box.left
    const end = axis === 'top' ? box.bottom : box.right
    if (end <= edge + 1) continue
    if (start > edge + 1) return start >= visibleEnd ? hit : hit ?? element
    hit = element
  }
  return hit
}

function fieldAtEdge(scroller: HTMLElement, axis: 'top' | 'left'): HTMLElement | null {
  return elementAtEdge(fieldsIn(scroller), scroller.getBoundingClientRect()[axis], Number.POSITIVE_INFINITY, axis)
}

/** 编辑区上沿压住的字段。分镜横条里再取左缘那一镜，竖排的预览才能对上这一镜。 */
function fieldAtTop(scroller: HTMLElement): HTMLElement | null {
  const hit = fieldAtEdge(scroller, 'top')
  if (!hit) return null
  const nested = hit.closest('.storyboard')
  const strip = nested instanceof HTMLElement ? nested : hit.querySelector('.storyboard')
  if (!(strip instanceof HTMLElement)) return hit
  return fieldAtEdge(strip, 'left') ?? hit
}

/**
 * 中栏与右栏按锚点对齐顶边，不按整栏高度比例换算。
 * paint 为真时铺选区色；上沿锚点只滚动预览。
 * 滚到正文顶端或底端后停住。
 */
let alignTicket = 0

function previewPaneOf(el: HTMLElement): HTMLElement | null {
  const preview = el.closest('.panes')?.querySelector('.pane-preview')
  return preview instanceof HTMLElement ? preview : null
}

function scrollEditorTo(source: HTMLElement, target: HTMLElement) {
  const scroller = source.closest('.ship-scroll')
  if (!(scroller instanceof HTMLElement)) return
  const delta = source.getBoundingClientRect().top - target.getBoundingClientRect().top
  if (Math.abs(delta) < 1) return
  scroller.scrollTop += delta
}

function clickedHit(hit: HTMLElement | null, anchor: string): HTMLElement | null {
  return hit instanceof HTMLElement && shown(hit) && hit.getAttribute('data-preview') === anchor ? hit : null
}

/** 整块用预览里的共同外框；当前格用点中的那一处，没有点中的节点就用文档顺序的第一处。 */
function alignTarget(hits: HTMLElement[], useCard: boolean, clicked: HTMLElement | null): HTMLElement | null {
  if (useCard) {
    const brick = previewBrick(hits)
    if (brick && (!clicked || brick.contains(clicked))) return brick
    return clicked ?? brick
  }
  if (clicked && hits.includes(clicked)) return clicked
  return hits[0] ?? null
}

/**
 * 点右栏只滚一次。整块的预览顶边落在中栏里，对齐后跟随仍会锁住整块，就对整块。
 * 对上去会高出中栏上沿时，跟随会改锁当前格，一开始就对当前格。
 */
function alignPair(
  field: HTMLElement,
  preview: ParentNode,
  hit: HTMLElement | null,
): { source: HTMLElement; target: HTMLElement } | null {
  const anchor = field.getAttribute('data-edit') ?? ''
  const clicked = clickedHit(hit, anchor)
  const card = field.closest('.body-card')
  const editor = field.closest('.ship-scroll')
  const editorTop = editor instanceof HTMLElement ? editor.getBoundingClientRect().top : Number.NEGATIVE_INFINITY
  if (card instanceof HTMLElement) {
    const brick = alignTarget(anchorsInPreview(preview, anchorsIn(card)).filter(shown), true, clicked)
    if (brick && brick.getBoundingClientRect().top >= editorTop - 1) return { source: card, target: brick }
  }
  const row = field.closest('.body-block')
  const source = row instanceof HTMLElement ? row : field
  const cell = alignTarget(anchorsInPreview(preview, [anchor]).filter(shown), false, clicked)
  if (!cell) return null
  return { source, target: cell }
}

function syncPreview(root: HTMLElement, anchor: string, editRoot: ParentNode | null, paint: boolean, ease = false) {
  const ticket = ++alignTicket
  const run = () => {
    if (ticket !== alignTicket || !root.isConnected || !editRoot) return
    const field = editRoot.querySelector(`[data-edit="${CSS.escape(anchor)}"]`)
    if (!(field instanceof HTMLElement) || !shown(field)) return
    if (paint) paintPreviewSelection(root, editRoot, anchor)
    const source = sourceBrick(field)
    const card = field.closest('.body-card')
    const useCard = card instanceof HTMLElement && source === card
    const hits = selectionHits(root, field).filter(shown)
    const target = useCard ? previewBrick(hits) : hits[0]
    if (!target) return
    const pane = root.closest('.pane-preview')
    const screen = target.closest('.device-screen-content')
    const scroller = screen instanceof HTMLElement
      ? screen
      : pane instanceof HTMLElement
        ? pane
        : root
    if (scroller.clientHeight === 0) return
    alignTops(scroller, source, target, ease)
  }
  run()
  window.requestAnimationFrame(run)
}

export function seekPreview(root: HTMLElement, anchor: string, editRoot: ParentNode | null, ease = false) {
  if (seekBlocked > 0) return
  syncPreview(root, anchor, editRoot, true, ease)
}

/** 点右栏时，右栏停在原地，中栏只滚一次把顶边对齐。字段还没挂上时返回 false。 */
export function alignEditToPreview(editRoot: HTMLElement, anchor: string, hit?: HTMLElement | null): boolean {
  const field = editRoot.querySelector(`[data-edit="${CSS.escape(anchor)}"]`)
  if (!(field instanceof HTMLElement)) return false
  const preview = previewPaneOf(field)
  if (preview) {
    const pair = alignPair(field, preview, hit ?? null)
    if (pair) scrollEditorTo(pair.source, pair.target)
  }
  editControl(field).focus({ preventScroll: true })
  return true
}

/** 只把预览滚到锚点，不铺选区色，也不移动中栏光标。 */
function alignPreview(root: HTMLElement, anchor: string, editRoot: ParentNode | null) {
  syncPreview(root, anchor, editRoot, false)
}

/** 字段还有一部分落在中栏滚动视口里。 */
function inEditorViewport(scroller: HTMLElement, field: HTMLElement): boolean {
  const view = scroller.getBoundingClientRect()
  const box = field.getBoundingClientRect()
  return box.bottom > view.top + 1 && box.top < view.bottom - 1
}

/**
 * 中栏滚动时带动右栏：聚焦的字段还在编辑区里就继续对齐它，外框留在这块上；
 * 滚出编辑区后才改用视口上沿压住的字段对齐，外框不会跟着换给上沿的其他内容。
 */
export function followPreview(preview: HTMLElement, edit: HTMLElement, focusAnchor: string) {
  if (followHeld > 0) return
  const scroller = edit.querySelector('.ship-scroll')
  if (!(scroller instanceof HTMLElement)) return
  if (focusAnchor) {
    const field = edit.querySelector(`[data-edit="${CSS.escape(focusAnchor)}"]`)
    if (field instanceof HTMLElement && inEditorViewport(scroller, field) && previewHits(preview, focusAnchor).some(shown)) {
      seekPreview(preview, focusAnchor, edit)
      return
    }
  }
  const top = fieldAtTop(scroller)
  const topAnchor = top?.getAttribute('data-edit') ?? ''
  if (topAnchor) alignPreview(preview, topAnchor, edit)
}

const blockKeep = new WeakMap<object, string>()
let blockKeepSeq = 0

/** 同一块对象在重排后仍能找到。下标会变，不能拿来当锚。 */
export function keepId(block: object): string {
  const existing = blockKeep.get(block)
  if (existing) return existing
  blockKeepSeq += 1
  const id = `k${blockKeepSeq}`
  blockKeep.set(block, id)
  return id
}

export type ShipScrollHold = {
  scroller: HTMLElement
  card: HTMLElement
  top: number
  prev: string
  next: string
}
/**
 * 锚点若已越过原来的上邻或下邻，说明这一块自己换了位置。
 * 插入或删除只改变它上方的高度，邻块仍留在原来的一侧。
 */
export function anchorMoved(cards: readonly string[], anchor: string, prev: string, next: string): boolean {
  const at = cards.indexOf(anchor)
  if (!anchor || at < 0) return false
  if (next) {
    const nextAt = cards.indexOf(next)
    if (nextAt >= 0 && nextAt < at) return true
  }
  if (prev) {
    const prevAt = cards.indexOf(prev)
    if (prevAt > at) return true
  }
  return false
}

/** 卡片窗口化后 data-keep 挂在行容器上，卡片自身没有；往上找一层。 */
export function keepOf(el: Element | null): string {
  if (!(el instanceof HTMLElement)) return ''
  const own = el.getAttribute('data-keep')
  if (own) return own
  const host = el.closest('[data-keep]')
  return host instanceof HTMLElement ? (host.getAttribute('data-keep') ?? '') : ''
}

function neighborKeep(card: HTMLElement, direction: -1 | 1): string {
  let cursor = direction < 0 ? card.previousElementSibling : card.nextElementSibling
  while (cursor) {
    const keep = keepOf(cursor)
    if (keep) return keep
    cursor = direction < 0 ? cursor.previousElementSibling : cursor.nextElementSibling
  }
  return ''
}

/** 视口上沿压住的正文卡片；上沿处于空白时，只取可见范围内的下一张。 */
function cardAtTop(scroller: HTMLElement): HTMLElement | null {
  const viewport = scroller.getBoundingClientRect()
  const cards = [...scroller.querySelectorAll<HTMLElement>('.body-card')].filter(shown)
  return elementAtEdge(cards, viewport.top, Math.min(window.innerHeight, viewport.bottom), 'top')
}

/** 目标卡片没有整体越过滚动区上沿时，它的高度变化不会推走更上方的内容。 */
export function inputKeepsShipScroll(root: HTMLElement, target: EventTarget | null, inputType: string): boolean {
  if (inputType.startsWith('history') || !(target instanceof Element)) return false
  const field = target.closest('[data-edit]')
  const card = field?.closest('.body-card')
  const scroller = field?.closest('.ship-scroll')
  if (!(field instanceof HTMLElement) || !(card instanceof HTMLElement) || !card.closest('.body-card-list')) return false
  if (!(scroller instanceof HTMLElement)) return false
  // 长 textarea 会在卡片内部滚动，不能用字段自身的顶边判断它是否在视口上方。
  return card.getBoundingClientRect().bottom >= scroller.getBoundingClientRect().top - 1
}

/** 记下滚动区上沿那一块。滚动锚定已关闭，改稿前要自己记下屏幕位置。 */
export function holdShipScroll(root: HTMLElement | null): ShipScrollHold | null {
  const scroller = root?.querySelector('.ship-scroll')
  if (!(scroller instanceof HTMLElement)) return null
  const card = cardAtTop(scroller)
  if (!card) return null
  // 窗口化时行容器才是稳定的位移参照，卡片本身在行内。
  const host = card.closest<HTMLElement>('[data-keep]') ?? card
  return {
    scroller,
    card: host,
    top: host.getBoundingClientRect().top,
    prev: neighborKeep(host, -1),
    next: neighborKeep(host, 1),
  }
}

function resolveHold(hold: ShipScrollHold): HTMLElement | null {
  if (hold.card.isConnected) return hold.card
  const keep = keepOf(hold.card)
  if (!keep) return null
  const found = hold.scroller.querySelector(`[data-keep="${CSS.escape(keep)}"]`)
  return found instanceof HTMLElement ? found : null
}

function keptCards(card: HTMLElement): string[] {
  const scope = card.closest('.body-card-list') ?? card.parentElement
  if (!scope) return []
  return [...scope.querySelectorAll('[data-keep]')].flatMap((el) => {
    const keep = keepOf(el)
    return keep ? [keep] : []
  })
}

/** 上沿那一块还在、且没有和邻块对调时，用滚动读数把它放回原来的屏幕位置。 */
export function restoreShipScroll(hold: ShipScrollHold | null): void {
  if (!hold) return
  const card = resolveHold(hold)
  if (!card || !hold.scroller.contains(card)) return
  const keep = keepOf(card)
  if (keep && anchorMoved(keptCards(card), keep, hold.prev, hold.next)) return
  const delta = card.getBoundingClientRect().top - hold.top
  if (Math.abs(delta) >= 1) hold.scroller.scrollTop += delta
}

/** 改稿后把焦点放回字段。字段还在画面里就不滚；整段都在画面外时只滚到刚好能看见。 */
export function placeEdit(root: HTMLElement, anchor: string): void {
  holdPreviewFollow()
  const el = root.querySelector(`[data-edit="${CSS.escape(anchor)}"]`)
  if (!(el instanceof HTMLElement)) return
  const scroller = el.closest('.ship-scroll')
  if (!(scroller instanceof HTMLElement)) {
    el.focus()
    return
  }
  el.focus({ preventScroll: true })
  const box = el.getBoundingClientRect()
  const view = scroller.getBoundingClientRect()
  const outside = box.bottom <= view.top + 1 || box.top >= view.bottom - 1
  if (outside) el.scrollIntoView({ block: 'nearest' })
}

/** 锚点标在字段上。字段本身能改就停在这里；否则进入可见的输入框，再不行就进入按钮。 */
function editControl(el: HTMLElement): HTMLElement {
  if (el.matches('textarea, input, select, button') && !el.matches(':disabled')) return el
  const field = el.querySelector(
    'textarea:not(:disabled), input:not(:disabled):not([type="hidden"]):not([type="file"]):not([type="checkbox"]):not([type="radio"]):not([aria-hidden="true"])',
  )
  if (field instanceof HTMLElement) return field
  const button = el.querySelector('button:not(:disabled)')
  if (button instanceof HTMLElement) return button
  return el
}

/** 目录和检查问题把字段顶到滚动区上沿。改稿不走这里。 */
export function focusEdit(root: HTMLElement, anchor: string) {
  holdPreviewFollow()
  const el = root.querySelector(`[data-edit="${CSS.escape(anchor)}"]`)
  if (!(el instanceof HTMLElement)) return
  const focus = editControl(el)
  const scroller = focus.closest('.ship-scroll')
  if (!(scroller instanceof HTMLElement)) {
    focus.focus()
    return
  }
  // 先聚焦但不让浏览器自己滚，再把目标顶到滚动区上沿。
  // 目录高亮按 25% 横线判定，顶到上沿才不会落到上一节。
  focus.focus({ preventScroll: true })
  const target = focus.closest<HTMLElement>('.body-card') ?? focus
  scrollTargetToStart(scroller, target, 'auto')
}

/** 窗口化正文对编辑器暴露的定位接口。行容器由正文自己管理，外部只给锚点。 */
export type BodyApi = {
  /**
   * 把锚点所在的卡片带进渲染范围。
   * start 顶到上沿，nearest 只保证看见，align 按右栏当前顶边对齐且不滚动右栏。
   * false 表示这个锚点不在正文块里，或 align 时卡片已经挂上、由调用方自己对齐。
   */
  reveal: (anchor: string, mode?: 'start' | 'nearest' | 'align', hit?: HTMLElement | null) => boolean
  /**
   * 窗口化正文里锚点所在卡片相对滚动内容上沿的偏移，未挂载的卡片也能按虚拟列表的测量值给出；
   * 非正文块或未启用窗口化时返回 null，由调用方回退到 DOM 锚点。
   */
  anchorTop: (anchor: string) => number | null
}

export function previewHitFromTarget(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null
  const hit = target.closest('[data-preview]')
  if (!(hit instanceof HTMLElement)) return null
  return hit.getAttribute('data-preview') ? hit : null
}
