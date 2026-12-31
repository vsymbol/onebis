import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { circleRevealRadius } from '../../web/src/lib/colorScheme.ts'
import { lightboxFlight } from '../../web/src/components/ImageLightbox.tsx'
import { playSound, soundEnabled, setSoundEnabled } from '../../web/src/lib/sound.ts'
import { takeJustCreated, markJustCreated } from '../../web/src/desk/justCreated.ts'
import { copyZh } from '../../web/src/lib/copy/zh.ts'
import { copyEn } from '../../web/src/lib/copy/en.ts'

const root = dirname(fileURLToPath(import.meta.url))
const webSrc = join(root, '../../web/src')
const read = (rel: string) => readFileSync(join(webSrc, rel), 'utf8')

test('主题层提供 M3 分档曲线与时长，旧弹簧只作兼容别名保留', () => {
  const theme = read('styles/theme.css')
  for (const token of [
    '--ease-exp-fast: cubic-bezier(0.42, 1.67, 0.21, 0.9)',
    '--ease-exp-default: cubic-bezier(0.38, 1.21, 0.22, 1)',
    '--ease-exp-slow: cubic-bezier(0.39, 1.29, 0.35, 0.98)',
    '--ease-std-spatial: cubic-bezier(0.27, 1.06, 0.18, 1)',
    '--ease-eff-fast: cubic-bezier(0.31, 0.94, 0.34, 1)',
    '--ease-eff-default: cubic-bezier(0.34, 0.8, 0.34, 1)',
    '--duration-exp-fast: 350ms',
    '--duration-exp-default: 500ms',
    '--duration-exp-slow: 650ms',
    '--duration-eff-fast: 150ms',
    '--duration-eff-default: 200ms',
    '--duration-toast: 1800ms',
  ]) {
    expect(theme).toContain(token)
  }
  expect(theme).toContain('--ease-spring:')
  expect(theme).toContain('--blur-dim: blur(4px) saturate(0.7)')
})

test('按压层用一份变量分级代替五份重复的 active 清单', () => {
  const components = read('styles/components.css')
  expect(components).toContain('--press-scale: 0.97')
  expect(components).toContain('--press-scale: 0.94')
  expect(components).toContain('--press-scale: 0.96')
  expect(components).toContain('--press-scale: 1')
  expect(components).toContain('--press-damp')
  // 按压层统一叠 10% 墨色状态层；薄底控件保留 1px 内描边，悬停外描线的条目改在 studioUsability 里断言保留 2px 外框
  expect(components).toContain('background-color: var(--color-fill-active)')
  expect(components).toContain('box-shadow: inset 0 0 0 1px var(--color-line)')
  // .pick-list a 的旧缩放规则已删除
  expect(components).not.toMatch(/\.pick-list a\)[^{]*\{[^}]*(?<![-\w])scale:\s*0\.9/)
})

test('灯箱 FLIP：从缩略图矩形到灯箱矩形的位移与等比缩放', () => {
  const flight = lightboxFlight(
    { left: 100, top: 100, width: 200, height: 100 },
    { left: 10, top: 20, width: 40, height: 20 },
  )
  expect(flight).not.toBeNull()
  expect(flight!.dx).toBe(-170)
  expect(flight!.dy).toBe(-120)
  expect(flight!.scale).toBeCloseTo(0.2, 6)
  expect(lightboxFlight({ left: 0, top: 0, width: 0, height: 0 }, { left: 0, top: 0, width: 10, height: 10 })).toBeNull()
  const lightbox = read('components/ImageLightbox.tsx')
  expect(lightbox).not.toContain('LIGHTBOX_EXIT_MS')
  expect(lightbox).toContain('freshZoomOrigin')
  expect(lightbox).toContain('onClick={requestClose}')
  // WAAPI 时长与曲线读主题 token，不在脚本里再维护一份常量
  expect(lightbox).toContain("cssTimeMs('--duration-exp-fast'")
  expect(lightbox).toContain("cssTimeMs('--duration-eff-default'")
  expect(lightbox).toContain("cssEasing('--ease-press'")
  expect(lightbox).not.toContain('SCRIM_OUT_MS')
})

test('主题揭示半径覆盖到最远角', () => {
  expect(circleRevealRadius(0, 0, 100, 100)).toBe(142)
  expect(circleRevealRadius(50, 50, 100, 100)).toBe(71)
  expect(circleRevealRadius(100, 0, 100, 100)).toBe(142)
  expect(circleRevealRadius(30, 80, 1440, 900)).toBe(Math.ceil(Math.hypot(1410, 820)))
})

test('主题切换：点击点写入变量、过渡期间排队而不是瞬切', () => {
  const source = read('lib/colorScheme.ts')
  expect(source).toContain("root.dataset.themeSwitch = 'true'")
  expect(source).toContain('--theme-x')
  expect(source).toContain('--theme-y')
  expect(source).toContain('--theme-r')
  expect(source).toContain('queuedApply')
  expect(source).toContain('queuedOrigin')
  expect(source).toContain('transition.finished.then(done, done)')
  // 不再出现“过渡中就直接 run()”的瞬切分支
  expect(source).not.toContain("root.dataset.themeSwitch === 'true'")
  const base = read('styles/base.css')
  expect(base).toContain('@keyframes theme-circle-reveal')
  expect(base).toContain('html[data-theme-switch=\'true\']::view-transition-new(root)')
})

test('跨平台切换：目录、正文、预览三栏同一组具名过渡，点击先点亮选中底并预取', () => {
  const base = read('styles/base.css')
  expect(base).toContain("html[data-nav='section'] .pane-list {\n    view-transition-name: desk-list;")
  expect(base).toContain("html[data-nav='section'] .pane-doc-body,\n  html[data-nav='section'] .ship-column {\n    view-transition-name: desk-doc-body;")
  expect(base).toContain("html[data-nav='section'] .pane-preview {\n    view-transition-name: desk-preview;")
  expect(base).toContain("html[data-nav='section'] :is(.pane-list, .pane-doc-body, .ship-column, .pane-preview) {\n    view-transition-class: desk-section-pane;")
  expect(base).toMatch(
    /::view-transition-group\(desk-doc\),\s*::view-transition-group\(seg-list\),\s*::view-transition-group\(seg-preview\),\s*::view-transition-group\(\*\.desk-section-pane\) \{\s*animation-duration: var\(--duration-panel\);\s*animation-timing-function: var\(--ease-spring\);/,
  )
  expect(base).toMatch(
    /::view-transition-old\(desk-doc\),\s*::view-transition-new\(desk-doc\),\s*::view-transition-old\(\*\.desk-section-pane\),\s*::view-transition-new\(\*\.desk-section-pane\) \{\s*animation-duration: var\(--duration-fast\);\s*animation-timing-function: var\(--ease-effect\);/,
  )
  expect(base).toMatch(/::view-transition-old\(root\) \{\s*animation: none;\s*opacity: 0;/)
  expect(base).toMatch(/::view-transition-new\(root\) \{\s*animation: none;\s*opacity: 1;/)
  expect(read('styles/components.css')).not.toMatch(/\.ship-column \{[^}]*contain: layout/)

  const leave = read('components/LeaveDirty.tsx')
  expect(leave).toContain('prefersReducedMotion()')
  expect(leave).toContain('document.startViewTransition')
  expect(leave).not.toContain('querySelector<HTMLElement>')
  expect(leave).not.toContain('transitionStart')

  const sidebar = read('components/Sidebar.tsx')
  expect(sidebar).toContain('useSyncExternalStore(subscribePendingDeskNav, getPendingDeskNav)')
  expect(sidebar).toContain('void resolveDeskTarget(to)')
  expect(sidebar).toContain('pendingLink ?? scroll.querySelector')
  expect(read('desk/useChannelDesk.tsx')).toContain('enabled: open')
})

test('缺口清零：按钮先变成「已齐」并触发一次里程碑，2.4s 后卸载', () => {
  const panel = read('editor/ReadinessPanel.tsx')
  expect(panel).not.toContain('if (gaps === 0 && !readiness.notice) return null')
  expect(panel).toContain('is-allclear')
  expect(panel).toContain('copy.check.allClear')
  expect(panel).not.toContain('allClearCompact')
  expect(panel).toContain("playSound('allclear')")
  expect(panel).toContain('vibrateMilestone(24)')
  expect(panel).toContain('<Celebration')
  expect(panel).toContain('aria-live="polite"')
  expect(panel).toContain("cssTimeMs('--duration-confetti-rain'")
  expect(panel).toContain("cssTimeMs('--duration-collapse'")
  expect(panel).toContain("cssTimeMs('--duration-eff-fast'")
  expect(panel).toContain('is-leaving')
  expect(panel).toContain('text-published')
  expect(panel).not.toContain('text-accent')
  expect(panel).toContain('prefersReducedMotion()')
  expect(copyZh.check.allClear).toBe('已齐 · 可导出')
  const css = read('styles/components.css')
  expect(css).toContain('.check-trigger.is-allclear')
  expect(css).toContain('.check-trigger.is-allclear.is-leaving')
  expect(css).toContain('@keyframes check-trigger-out')
  expect(css).toContain('.celebration-rain')
  expect(css).toContain('.celebration-ring')
  expect(css).toContain('.celebration-flake')
})

test('完备性入口在缺项时是状态文字而非按钮形态，只有清零瞬间的绿徽章带底边', () => {
  const css = read('styles/components.css')
  const base = css.match(/\.check-trigger \{([^}]*)\}/)?.[1] ?? ''
  expect(base).toContain('border: 1px solid transparent')
  expect(base).toContain('background: transparent')
  expect(base).toContain('font-weight: var(--font-weight-normal)')
  expect(base).not.toContain('var(--color-fill)')
  const panel = read('editor/ReadinessPanel.tsx')
  expect(panel).toContain('{allClear ? <DESK_MARK.chevronDown')
})

test('庆祝粒子：减弱动态下不创建光环、纸屑与画布', () => {
  const celebration = read('components/Celebration.tsx')
  expect(celebration).toContain("from '../lib/motion.ts'")
  expect(celebration).toContain('prefersReducedMotion()')
  expect(celebration).toContain('if (reduced.current) return null')
  expect(celebration).toContain('const FLAKES = 12')
  expect(celebration).toContain('requestAnimationFrame')
  expect(celebration).toContain('cancelAnimationFrame')
})

test('保存落定：同宽图标槽 spinner→勾号，落定触发 settle 音', () => {
  const save = read('components/saveStatus.tsx')
  expect(save).toContain('ship-save-icon')
  expect(save).toContain('ship-save-check')
  expect(save).toContain('is-drawn')
  expect(save).toContain("playSound('settle')")
  const css = read('styles/components.css')
  expect(css).toContain('.ship-save-check.is-drawn path')
  expect(css).toContain('@keyframes stroke-draw')
})

test('阶段徽章：图标旋入与文字交叉淡入，置灰项轻推带说明', () => {
  const badge = read('components/StatusBadge.tsx')
  expect(badge).toContain('aria-describedby={allowed ? undefined : blockedId}')
  expect(badge).toContain("nudgeElement(target.closest('[data-disabled], [aria-disabled=\"true\"]'), 'is-blocked')")
  const css = read('styles/components.css')
  expect(css).toContain('@keyframes status-mark-in')
  expect(css).toContain('rotate: -8deg')
  expect(css).toContain('@keyframes status-label-in')
  expect(css).toContain('@keyframes blocked-nudge')
})

test('缺项受阻主操作：外层承接层轻推并展开清单', () => {
  const header = read('desk/DocHeader.tsx')
  expect(header).toContain('ship-head-hold')
  expect(header).toContain('nudgeElement(blockedRef.current)')
  expect(header).toContain('setCheckSignal((n) => n + 1)')
  expect(header).toContain('openSignal={checkSignal}')
  const css = read('styles/components.css')
  expect(css).toContain('.ship-head-hold > *')
  expect(css).toContain('pointer-events: none')
})

test('音效：默认开启、可持久化关闭，静默环境不报错', () => {
  const source = read('lib/sound.ts')
  expect(source).toContain("localStorage.getItem(SOUND_KEY) !== 'off'")
  expect(source).toContain('useSyncExternalStore(subscribe, soundEnabled, () => true)')
  expect(source).toContain("playSound('press')")
  expect(source).toContain('navigator.vibrate')
  expect(source).toContain("bindSoundPress")
  const before = soundEnabled()
  expect(before).toBe(true)
  setSoundEnabled(false)
  expect(soundEnabled()).toBe(false)
  expect(() => playSound('allclear')).not.toThrow()
  setSoundEnabled(true)
  expect(soundEnabled()).toBe(true)
  const main = read('main.tsx')
  expect(main).toContain('bindSoundPress()')
  const settings = read('pages/Settings.tsx')
  expect(settings).toContain('<Switch')
  expect(read('ui/Switch.tsx')).toContain('role="switch"')
  expect(settings).toContain('setSoundEnabled(next)')
  expect(copyZh.settings.appearance.sound).toBe('操作音效')
  expect(copyEn.settings.appearance.sound).toBe('Interaction sounds')
})

test('复制按钮：成功走全局提示、失败轻摇', () => {
  const copy = read('components/CopyButton.tsx')
  expect(copy).toContain('copy-shake')
  expect(copy).not.toContain('copy-check')
  const css = read('styles/components.css')
  expect(css).toContain('@keyframes copy-shake')
  expect(css).not.toContain('.copy-check')
})

test('新建稿件：列表行 0fr→1fr 展开只在刚创建后发生一次', () => {
  markJustCreated('doc_1')
  expect(takeJustCreated()).toBe('doc_1')
  expect(takeJustCreated()).toBeNull()
  const create = read('desk/useCreateManuscript.ts')
  expect(create).toContain('markJustCreated(created.id)')
  const list = read('desk/DeskList.tsx')
  expect(list).toContain('takeJustCreated')
  expect(list).toContain('is-just-created')
  const css = read('styles/components.css')
  expect(css).toContain('@keyframes pick-row-open')
  expect(css).toContain('grid-template-rows: 0fr')
})

test('专注模式：只静态虚化两侧，中栏不动，没有浮层和打字机动画', () => {
  const css = read('styles/components.css')
  expect(css).toContain('.desk.is-focus .desk-sidebar,')
  expect(css).toContain('.desk.is-focus .pane-list,')
  expect(css).toContain('.desk.is-focus .pane-preview {')
  expect(css).toContain('opacity: 0.14')
  expect(css).toContain('filter: var(--blur-dim)')
  expect(css).toContain('pointer-events: none')
  // 中栏不缩放、不加阴影、不做动画；也没有底部浮层与打字机滚动。
  expect(css).not.toContain('.desk.is-focus .pane-doc-ship')
  expect(css).not.toContain('scale: 1.008')
  expect(css).not.toContain('.focus-bar')
  expect(css).not.toContain('.is-typewriter')
  expect(css).not.toContain('@keyframes focus-bar-in')
  // 旧 0.34 淡化规则与中栏正文淡化都不再残留
  expect(css).not.toContain('opacity: 0.34')
  expect(css).not.toContain('专注模式升级')
  expect(css).not.toMatch(/\.desk\.is-focus[^{}]*\.body-card/)
})

test('预览反馈气泡：样式与脚本共享同一个 --duration-toast 变量', () => {
  const controls = read('editor/PreviewControls.tsx')
  expect(controls).toContain("cssTimeMs('--duration-toast'")
  expect(controls).not.toContain('setNotice(null), 1800')
  const css = read('styles/components.css')
  expect(css).not.toContain('1640ms')
  expect(css).toContain('var(--duration-toast-stay)')
})
test('滚动边缘渐隐只有一套实现：所有上下滚动挂点共用 .scroll-fade-y', () => {
  const css = read('styles/components.css')
  const theme = read('styles/theme.css')
  expect(css).toContain('.scroll-fade-y {')
  expect(css).toContain('animation-timeline: --scroll-fade-top, --scroll-fade-bottom')
  // 压暗式阴影与 scroll-state 回退整套退役，不再出现第二套实现。
  expect(css).not.toMatch(/\.scroll-edge\b|scroll-state/)
  expect(theme).not.toContain('--color-edge-shadow')
  // 侧栏导航不挂内容遮罩：顶栏与底栏固定，中间列表在上下两端用固定高度的渐进模糊带提示还有隐藏内容。
  const sidebar = read('components/Sidebar.tsx')
  expect(sidebar).not.toContain('scroll-fade-y')
  expect(sidebar).toContain('desk-sidebar-list')
  expect(sidebar).toContain('desk-sidebar-edge--top')
  expect(sidebar).toContain('desk-sidebar-edge--bottom')
  expect(css).toMatch(/\.desk-sidebar-edge \{[^}]*height: --spacing\(4\);[^}]*backdrop-filter: var\(--backdrop-edge\);/)
  expect(css).toContain('.desk-sidebar-list[data-edge-top] .desk-sidebar-edge--top')
  expect(css).toContain('.desk-sidebar-list[data-edge-bottom] .desk-sidebar-edge--bottom')
  expect(css).toMatch(/\.desk-sidebar::before \{[^}]*inset: 0;[^}]*backdrop-filter: var\(--backdrop-side\);/)
  expect(css).not.toContain('.desk-side-dock::before')
  expect(css).not.toContain('--side-dock-h')
  const spots = [
    'editor/DocLayout.tsx',
    'editor/WechatEditor.tsx',
    'pages/OutboxDesk.tsx',
    'pages/DouyinDesk.tsx',
    'desk/DeskList.tsx',
    'components/ChannelKitPanel.tsx',
    'components/CapabilityRail.tsx',
    'pages/Skills.tsx',
    'editor/RevisionPanel.tsx',
    'components/CommandPalette.tsx',
    'components/LlmFieldWrite.tsx',
    'components/SearchOverlay.tsx',
    'editor/WritePopover.tsx',
    'components/saveStatus.tsx',
    'components/DirectoryPicker.tsx',
  ]
  for (const spot of spots) expect(read(spot), spot).toContain('scroll-fade-y')
})
