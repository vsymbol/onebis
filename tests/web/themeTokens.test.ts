import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const root = dirname(fileURLToPath(import.meta.url))
const styles = join(root, '../../web/src/styles')
const web = join(root, '../../web/src')

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) walk(path, out)
    else if (entry.name.endsWith('.tsx')) out.push(path)
  }
  return out
}

test('onebis 样式只在主题里写色值，组件里的间距走 Tailwind 刻度', () => {
  const components = readFileSync(join(styles, 'components.css'), 'utf8')
  const base = readFileSync(join(styles, 'base.css'), 'utf8')
  const theme = readFileSync(join(styles, 'theme.css'), 'utf8')
  const css = `${components}\n${base}`

  expect(css).not.toMatch(/#[0-9a-fA-F]{3,8}/)
  expect(css).not.toMatch(/rgb\(/)
  expect(css).not.toMatch(/-?\d+(?:\.\d+)?rem\b/)
  const px = css.match(/-?\d+(?:\.\d+)?px\b/g) ?? []
  expect(px.every((value) => value === '1px' || value === '-1px' || value === '0px')).toBe(true)
  expect(components).toContain('--spacing(')
  expect(css).not.toMatch(/var\(\s*(?:--spacing\(|var\(|calc\()/)
  expect(base).toContain('--breakpoint-lg: theme(--breakpoint-lg)')
  expect(components).toContain('theme(--breakpoint-lg)')
  expect(components).toContain('theme(--breakpoint-sm)')
  expect(css).not.toMatch(/--spacing\(\d+\.(?:25|75)\)/)
  expect(css).not.toMatch(/line-height:\s*\d/)
  expect(css).toContain('var(--leading-relaxed)')
  expect(css).toContain('var(--font-serif)')
  expect(css).not.toContain('Songti')
  expect(theme).toContain('--spacing-phone: 24.375rem;')
  expect(theme).toContain('--container-dialog: 44rem;')
  expect(theme).not.toContain('--font-weight-strong')
  expect(theme).toContain('--font-serif:')
  expect(theme).toMatch(/--font-mono:[^;]*"Hiragino Sans GB"[^;]*"PingFang SC"[^;]*monospace;/)
  expect(theme).toContain('--spacing-control: calc(var(--spacing) * 10);')
  expect(theme).toContain('--spacing-sidebar: 13.5rem;')
  expect(theme).toContain('--spacing-titlebar: 0px;')
  expect(theme).toMatch(/html\[data-shell='desktop'\] \{\n {2}--spacing-titlebar: calc\(var\(--spacing\) \* 9\);\n\}/)
  expect(theme).toMatch(/@property --desk-inset \{[^}]*initial-value: 0px;/)
  expect(theme).toMatch(/@property --pane-preview-target \{[^}]*initial-value: 0px;/)
  expect(theme).toContain('--shift-menu: -5px;')
  expect(theme.slice(theme.indexOf('@theme'), theme.indexOf('/* 侧栏闲置图标'))).not.toContain('--desk-inset:')
  expect(theme).toContain('--spacing-list: 17.5rem;')
  expect(theme).not.toContain('--breakpoint-desk')
  expect(theme).not.toContain('--breakpoint-narrow')
  expect(theme).not.toContain('--breakpoint-pane')
  expect(theme).not.toContain('--breakpoint-doc')
  expect(theme).toContain('--color-selected:')
  expect(theme).toContain('--color-review-soft:')
  expect(theme).toContain('--color-danger-soft:')
  expect(css).not.toMatch(/scale\(0\.\d+\)/)
  expect(components).not.toMatch(/!important/)
  expect(css).not.toMatch(/ui-monospace/)
  for (const ring of components.matchAll(/:focus-visible\s*\{([^}]*)\}/g)) {
    if (!ring[1].includes('outline')) continue
    expect(ring[1]).toMatch(/outline:\s*none/)
  }
  expect(theme).toMatch(/@media \(forced-colors: active\) \{\n\s*:focus-visible \{\n\s*outline: 2px solid Highlight;\n\s*outline-offset: 0;\n\s*\}\n\}/)
  expect(theme).not.toContain('--spacing-dialog-')
  expect(css).not.toMatch(/font-weight:\s*\d/)
  expect(css).not.toContain('var(--font-weight-strong)')
  expect(css).toContain('var(--font-weight-semibold)')
  expect(theme).toContain('--color-grouped:')
  expect(theme).toContain('--color-surface: light-dark(oklch(99.6% 0.001 252),')
  expect(theme).toContain('--color-card-focus: light-dark(oklch(99.9% 0.001 252),')
  expect(theme).not.toContain('--color-paper-card')
  expect(theme).not.toContain('--color-paper-line')
  expect(theme).not.toContain('--color-paper-line-strong')
  expect(theme).not.toContain('暖纸')
  expect(theme).toContain('--canvas-wash-color:')
  expect(theme).toContain('var(--canvas-wash-top)')
  expect(theme).toContain('var(--canvas-wash-bottom)')
  expect(theme).not.toContain('--canvas-wash-rail')
  expect(theme).not.toContain('--canvas-wash-list')
  expect(theme).not.toMatch(/--canvas-wash-(?:top|bottom):\s*light-dark\(\d+%,\s*\d+%\)/)
  expect(theme.match(/--canvas-wash:/g)).toHaveLength(2)
  expect(theme.match(/radial-gradient\(/g)).toHaveLength(2)
  expect(theme).toContain('--canvas-wash: none')
  expect(theme).toContain('--color-surface:')
  expect(theme).not.toContain('--color-canvas:')
  expect(theme).not.toContain('--color-list:')
  expect(theme).not.toContain('--color-well:')
  expect(theme).not.toContain('--shadow-main:')
  expect(theme).not.toContain('--shadow-side:')
  expect(theme).not.toContain('--color-line-control:')
  expect(theme).toContain('--color-scrim:')
  expect(theme).toContain('--color-disabled:')
  expect(theme).toContain('--color-disabled-container:')
  expect(components).toContain('var(--color-disabled)')
  expect(components).not.toMatch(/:disabled[^{]*\{[^}]*opacity/)
  expect(components).not.toMatch(/\[data-disabled\][^{]*\{[^}]*opacity/)
  expect(components).not.toMatch(/\[aria-disabled='true'\][^{]*\{[^}]*opacity/)
  expect(theme).toContain('--color-hover:')
  expect(theme).toContain('--color-glass:')
  expect(theme).toContain('--color-text-selection:')
  expect(theme).not.toContain('--color-sync:')
  expect(theme).not.toContain('--color-hover-side')
  expect(theme).not.toContain('--color-side-solid')
  expect(theme).not.toContain('--blur-side')
  expect(theme).not.toContain('--blur-panel')
  expect(theme).toContain('--backdrop-side: blur(24px) saturate(2)')
  expect(theme).toContain('--glass-sheen: linear-gradient(116deg, transparent 24%, rgb(255 255 255 / 8%) 35%, rgb(255 255 255 / 2%) 43%, transparent 55%)')
  expect(theme).toContain('--backdrop-bar: blur(20px) saturate(1.6)')
  expect(theme).toContain('--backdrop-panel: blur(18px) saturate(1.5)')
  expect(theme).toContain('--backdrop-side: none')
  expect(theme).toContain('--glass-sheen: none')
  expect(theme).toContain('--color-scrollbar:')
  expect(theme).toContain('prefers-color-scheme: dark')
  expect(theme).toContain('light-dark(')
  expect(theme).toContain('@container style(--color-scheme: dark)')
  expect(theme).not.toContain(':root:where(')
  expect(theme.match(/--color-surface:/g)?.length).toBe(2)
  expect(theme).not.toContain('rgb(84 56 44')
  // 滚动条：Firefox 等走标准 thin；Chromium/Electron 用 4px 的 ::-webkit-scrollbar 进一步收窄。
  expect(base).toContain('@supports selector(::-webkit-scrollbar)')
  expect(base.match(/scrollbar-width:\s*thin/g)).toHaveLength(1)
  expect(base).toContain('scrollbar-color: transparent transparent')
  expect(base).toMatch(/::-webkit-scrollbar \{\s*width: --spacing\(1\);\s*height: --spacing\(1\);/)
  // 滑块只随滚动出现：不写 hover/focus-within 常驻规则，统一读 scrollActivity 维护的 data-scrolling。
  expect(base).toContain("[data-scrolling='true']::-webkit-scrollbar-thumb")
  expect(base).toMatch(/\[data-scrolling='true'\] \{\s*scrollbar-color: var\(--color-scrollbar\) transparent;/)
  expect(base).not.toContain(':hover::-webkit-scrollbar-thumb')
  expect(base).not.toContain(':focus-within::-webkit-scrollbar-thumb')
  // 组件里不得再写局部 thin，否则 Chromium 会禁用 4px 的 WebKit 伪元素，滚动条退回 11px。
  expect(components).not.toContain('scrollbar-width: thin')
  expect(base).toContain('color-scheme: light dark')
  expect(base).toContain("html:has(> head > meta[name='color-scheme'][content='dark'])")
  expect(base).toContain("html:has(> head > meta[name='color-scheme'][content='light'])")
  expect(theme).toContain('--shadow-glass:')
  expect(theme).toContain('--shadow-toast:')
  expect(components).toContain('var(--backdrop-side)')
  expect(components).toContain('var(--backdrop-panel)')
  expect(components).not.toContain('saturate(')
  expect(components).not.toContain('prefers-reduced-transparency')
  expect(components).not.toContain('prefers-color-scheme')
})

test('正文栏滚动轨道默认只画刻度、悬浮才显示内容，底栏靠右并保持紧凑', () => {
  const components = readFileSync(join(styles, 'components.css'), 'utf8')
  const rail = /\.ship-outline-rail \{([^}]*)\}/.exec(components)?.[1] ?? ''
  const shown = /\.ship-outline-rail\[data-visible='true'\] \{([^}]*)\}/.exec(components)?.[1] ?? ''
  const label = /\.ship-outline-mark-label \{([^}]*)\}/.exec(components)?.[1] ?? ''
  const mark = /(?:^|\n)\.ship-outline-mark \{([^}]*)\}/.exec(components)?.[1] ?? ''
  const tick = /\.ship-outline-mark-tick \{([^}]*)\}/.exec(components)?.[1] ?? ''
  const tickActive = /\.ship-outline-mark\.is-current \.ship-outline-mark-tick,\n\.ship-outline-mark:hover \.ship-outline-mark-tick \{([^}]*)\}/.exec(components)?.[1] ?? ''
  const revealed = /\.ship-outline-mark:hover \.ship-outline-mark-label,\n\.ship-outline-mark:focus-visible \.ship-outline-mark-label \{([^}]*)\}/.exec(components)?.[1] ?? ''
  const status = /(?:^|\n)\.ship-statusbar \{([^}]*)\}/.exec(components)?.[1] ?? ''

  expect(rail).toContain('right: 0;')
  expect(rail).toContain('visibility: hidden;')
  expect(rail).toContain('pointer-events: none;')
  expect(shown).toContain('visibility: visible;')
  expect(label).toContain('padding: --spacing(0.5) --spacing(2);')
  expect(label).toContain('border-radius: var(--radius-sm);')
  expect(label).toContain('background: var(--color-surface-inverse);')
  expect(label).toContain('color: var(--color-ink-inverse);')
  expect(label).toContain('box-shadow: none;')
  expect(label).toContain('visibility: hidden;')
  expect(label).toContain('opacity: 0;')
  expect(revealed).toContain('visibility: visible;')
  expect(revealed).toContain('opacity: 1;')
  expect(revealed).not.toContain('transform')
  expect(mark).toContain('color: var(--color-faint);')
  expect(tick).toContain('width var(--duration-sync) var(--ease-effect)')
  expect(tick).toContain('background-color var(--duration-sync) var(--ease-effect)')
  expect(tickActive).toContain('width: --spacing(2);')
  expect(tickActive).toContain('background: var(--color-accent);')
  expect(components).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\s*\.ship-outline-rail,\s*\.ship-outline-mark-label,\s*\.ship-outline-mark-tick \{\s*transition: none;/)
  expect(status).toContain('justify-content: flex-end;')
  expect(status).toContain('min-height: --spacing(5);')
  expect(status).toContain('padding: 0 var(--spacing-head-inset);')
})

test('平台栏浮层上下留白略大于左右', () => {
  const components = readFileSync(join(styles, 'components.css'), 'utf8')
  expect(components).toMatch(/\.desk-sidebar \{[^}]*margin: --spacing\(3\) --spacing\(2\);/)
})

test('目录当前稿用略强灰边、当前节用浅强调底色，中右栏聚焦保留书封蓝外框', () => {
  const components = readFileSync(join(styles, 'components.css'), 'utf8')
  const theme = readFileSync(join(styles, 'theme.css'), 'utf8')

  expect(components).toMatch(/\.pane-list \.pick-list > li:has\(a\[aria-current='page'\]\) \{\s*background: var\(--color-surface\);\s*box-shadow:\s*inset 0 0 0 1px var\(--color-line-strong\),\n\s*var\(--shadow-row\);\s*\}/)
  expect(components).not.toMatch(/\.pane-list \.pick-list > li:has\(a\[aria-current='page'\]\) \{[^}]*--color-accent/)
  expect(components).not.toMatch(/\.pane-list \.pick-list a\[aria-current='page'\] \{[^}]*background:/)
  expect(components).toMatch(/\.pick-outline-item\.is-current \{\s*anchor-name: --outline-current;\s*background: var\(--color-selected\);\s*color: var\(--color-accent-ink\);\s*font-weight: var\(--font-weight-semibold\);\s*\}/)
  expect(components).toMatch(/\.pick-outline-item\.is-current \.pick-outline-no \{\s*color: inherit;\s*\}/)
  expect(components).toMatch(/\.body-card:focus-within \{\s*z-index: 1;\s*background: var\(--color-card-focus\);\s*box-shadow:\s*0 0 0 --spacing\(0\.5\) var\(--color-accent\),\n\s*var\(--shadow-card-focus\);\s*\}/)
  expect(components).toMatch(/\.body-card-yellow:focus-within \{\s*background: var\(--color-quote-tint\);\s*\}/)
  expect(components).toMatch(/\.body-card:focus-within:has\(\.body-block ~ \.body-block\) \.body-block:focus-within \{\s*outline: --spacing\(0\.5\) solid var\(--color-accent\);\s*border-radius: var\(--radius-track\);\s*\}/)
  expect(components).toMatch(/\.pane-preview \.scope-frame-host::after \{[^}]*border: --spacing\(0\.5\) solid var\(--color-accent\);/)
  expect(components).toMatch(/\.pane-preview \.preview-focus-layer \{[^}]*position: absolute;[^}]*pointer-events: none;\s*\}/)
  expect(components).toMatch(/\.pane-preview \.scope-frame-fragment \{[^}]*box-shadow: 0 0 0 --spacing\(0\.5\) var\(--color-accent\);[^}]*\}/)
  expect(components).toMatch(/\.xhs-thumb\.is-current \.xhs-thumb-frame \{\s*outline: --spacing\(0\.5\) solid var\(--color-link\);/)
  expect(theme).toContain('--shadow-card-focus:')
})

test('手机预览几何只保留一个 dp 换算令牌', () => {
  const components = readFileSync(join(styles, 'components.css'), 'utf8')
  const preview = readFileSync(join(styles, 'preview-web-platforms.css'), 'utf8')
  const css = `${components}\n${preview}`.replace(/\/\*[\s\S]*?\*\//g, '')

  expect(components).toContain('--preview-dp: calc(var(--spacing-phone) / 360);')
  expect(preview).not.toMatch(/var\(--dp\b/)
  expect(preview).not.toMatch(/--dp\s*:/)
  expect(components).not.toMatch(/--dp\s*:/)
  expect(css).not.toMatch(/-?\d+(?:\.\d+)?dp\b/)
})

test('手机预览外框与屏幕共用一条连续曲率曲线，横纵半径按宽高分配', () => {
  const components = readFileSync(join(styles, 'components.css'), 'utf8')
  const rule = (selector: string) => new RegExp(`${selector} \\{([^}]*)\\}`).exec(components)?.[1] ?? ''
  const frame = rule('\\.device-phone')
  const screen = rule('\\.device-phone \\.device-screen')

  expect(frame).toContain('border-radius: 18.97% / 9.28%;')
  expect(frame).toContain('corner-shape: superellipse(1.13);')
  expect(screen).toContain('inset: 0.82% 1.74%;')
  expect(screen).toContain('border-radius: 17.85% / 8.6%;')
  expect(screen).toContain('corner-shape: superellipse(1.13);')
  expect(components.match(/corner-shape:/g)).toHaveLength(2)
  expect(components).not.toMatch(/@supports[^{]*corner-shape/)
  expect(`${frame}${screen}`).not.toContain('clip-path')
})

test('稿件台工作区按现有栏宽封顶，整窗平面画布只在平台栏一列晕染', () => {
  const theme = readFileSync(join(styles, 'theme.css'), 'utf8')
  const components = readFileSync(join(styles, 'components.css'), 'utf8')
  const desk = /(?:^|\n)\.desk \{([^}]*)\}/.exec(components)?.[1] ?? ''

  expect(theme).toContain('--spacing-list: 17.5rem;')
  expect(theme).toContain('--container-compact: 56.75rem;')
  expect(theme).toContain('--container-list: 65rem;')
  expect(theme).toContain('--container-panes: 74rem;')
  expect(theme).toContain('--container-workspace: 93.75rem;')
  expect(theme).toContain('--spacing-list-min: 12.5rem;')
  expect(theme).toContain('--spacing-preview-min: 17.5rem;')
  expect(theme).toContain('--spacing-control-sm: calc(var(--spacing) * 7.5);')
  expect(theme).toContain('--spacing-head: calc(var(--spacing) * 13);')
  expect(theme).toContain('--spacing-head-inset: calc(var(--spacing) * 4);')
  expect(theme).toContain('--container-ship-fold: 720px;')
  expect(theme).not.toContain('--container-ship-unfold')
  expect(theme).toContain('--container-desk: calc(var(--spacing-sidebar) + var(--container-workspace));')
  expect(theme).toContain('--desk-origin: max(0px, calc(50% - var(--container-desk) / 2));')
  expect(theme).toContain('at 42% 14%')
  expect(theme).toContain('at 46% 84%')
  expect(desk).toContain('grid-template-columns: minmax(0, var(--container-desk));')
  expect(desk).toContain('justify-content: center;')
  expect(desk).toContain('background-color: var(--color-grouped);')
  expect(desk).not.toContain('background-image:')
  expect(desk).toContain('padding: var(--spacing-titlebar) 0 0;')

  // 洗色只铺在平台栏一列：从窗口顶边（含桌面标题带）起，宽度随平台栏收放，右缘渐隐；
  // 超宽屏工作区居中后，左侧再带出一段渐隐带，避免晕染在工作区起点硬切。
  const wash = /\.desk::before \{([^}]*)\}/.exec(components)?.[1] ?? ''
  expect(wash).toContain('--wash-span: calc(var(--desk-inset) + --spacing(14));')
  expect(wash).toContain('--wash-bleed: clamp(0px, calc(50vw - var(--container-desk) / 2), --spacing(14));')
  expect(wash).toContain('inset: 0 auto 0 calc(var(--desk-origin) - var(--wash-bleed));')
  expect(wash).toContain('width: calc(var(--wash-span) + var(--wash-bleed));')
  expect(wash).toContain('background-image: var(--canvas-wash);')
  expect(wash).toContain('transparent 0,')
  expect(wash).toContain('var(--color-ink) var(--wash-bleed),')
  expect(wash).toContain('var(--color-ink) calc(100% - var(--wash-span) * 0.32),')
  expect(wash).toContain('transparent 100%')

  // 稿单、正文栏、预览和整页容器都透出 .desk 的同一张画布，不再另铺暖色表面。
  const rule = (selector: string) => components.match(new RegExp(`${selector} \\{([^}]*)\\}`))?.[1] ?? ''
  expect(rule('\\.pane-doc')).toContain('background: transparent;')
  expect(components).not.toContain('.panes:not(.panes-two):not(.panes-stage)::before')
  expect(components).not.toContain('--color-paper-card')
  expect(rule('\\.body-card')).toContain('background: var(--color-surface);')
  expect(rule('\\.home-view')).not.toContain('background')
  expect(components).not.toMatch(/\.settings-page \{[^}]*background/)
  expect(rule('\\.pane-doc-ship')).toContain('overflow: clip;')
  expect(components).toMatch(/\.panes:not\(\.panes-stage\) \.pane-doc:not\(\.pane-doc-ship\) \{\s*min-height: 0;\s*overflow: auto;/)
  expect(rule('\\.pane-doc-ship .ship-head')).toContain('background: transparent;')
  expect(components).toMatch(/html\[data-shell='desktop'\] \.desk-titlebar-drag \{[^}]*-webkit-app-region: drag;/)
  // 编辑区、发布记录与操作记录共用同一条 744 像素内容列居中：后两者渲染在 .body-edit 之外，宽中栏下不再铺满整栏而与编辑区错开。
  expect(components).toMatch(/\.body-edit,\s*\.ship-panel,\s*\.doc-trail \{\s*width: min\(100%, var\(--container-sheet\)\);\s*margin-inline: auto;\s*\}/)

  // 四栏窄于 1500 时缺口从预览/稿单按 6:4 收；块名槽能放下 4 字块名（发布说明、发布记录），不再做二段挤压换算。
  const panes = /(?:^|\n)\.panes \{([^}]*)\}/.exec(components)?.[1] ?? ''
  expect(panes).toContain('--pane-deficit: max(0px, calc(var(--container-workspace) - 100cqw));')
  expect(panes).toMatch(/--pane-preview-target:[\s\S]*?var\(--pane-deficit\) \* 0\.6/)
  expect(panes).toMatch(/--pane-list-target:[\s\S]*?var\(--pane-deficit\) \* 0\.4/)
  const scroll = /(?:^|\n)\.ship-scroll \{([^}]*)\}/.exec(components)?.[1] ?? ''
  const edit = /(?:^|\n)\.body-edit \{([^}]*)\}/.exec(components)?.[1] ?? ''
  const card = /(?:^|\n)\.body-card \{([^}]*)\}/.exec(components)?.[1] ?? ''
  expect(scroll).toContain('--ship-pad-x: --spacing(3);')
  expect(scroll).toContain('padding: --spacing(2) var(--ship-pad-x) --spacing(8);')
  expect(edit).toContain('gap: --spacing(4);')
  expect(card).toContain('padding: --spacing(3.5) --spacing(4);')
  expect(components).toMatch(/\.body-card \+ \.body-card\[data-kind='section'\] \{\s*margin-top: --spacing\(6\);/)
  expect(components).toMatch(/\.channel-spine \{\s*flex: none;\s*padding: --spacing\(1\.5\) --spacing\(2\.5\);/)
  expect(components).toMatch(/\.pane-list \.pick-list \{\s*gap: --spacing\(2\);/)
  expect(components).toMatch(/\.pane-list \.pick-list > li:has\(a\[aria-current='page'\]\) \{\s*background: var\(--color-surface\);\s*box-shadow:\s*inset 0 0 0 1px var\(--color-line-strong\),/)
  expect(components).not.toMatch(/\.pane-list \.pick-list a\[aria-current='page'\] \{[^}]*background:/)
  expect(components).toMatch(/\.pick-outline-item\.is-current \{\s*anchor-name: --outline-current;\s*background: var\(--color-selected\);\s*color: var\(--color-accent-ink\);\s*font-weight: var\(--font-weight-semibold\);\s*\}/)
  expect(components).toMatch(/\.pick-outline-item\.is-current \.pick-outline-no \{\s*color: inherit;\s*\}/)
  expect(scroll).toContain('--ship-label-w: --spacing(15);')
  expect(scroll).toContain('--ship-label-gap: --spacing(2.5);')
  expect(scroll).toContain('--ship-gutter: calc(var(--ship-label-w) + var(--ship-label-gap));')
  expect(scroll).toContain('--field-label-w: --spacing(15.5);')
  expect(scroll).toContain('--field-col-gap: --spacing(3);')
  expect(scroll).toContain('--field-row-pad-x: --spacing(2);')
  expect(scroll).toContain('--field-row-pad-y: --spacing(2);')
  expect(scroll).toContain('--field-label-line: calc(var(--text-xs) * var(--text-xs--line-height));')
  expect(components).toMatch(/\.ship-scroll:lang\(en\) \{\s*--ship-label-w: --spacing\(18\);\s*--field-label-w: --spacing\(29\.5\);/)
  expect(components).not.toContain('--ship-squeeze')
  expect(theme).toContain('--container-sheet: 46.5rem;')
  // 稿单条目保留可读的浅内线；目录栏状态用阶段图标区分，不再加装饰圆点。
  expect(components).toMatch(/\.pane-list \.pick-list \{[^}]*padding: 0 --spacing\(2\);/)
  expect(components).toMatch(
    /\.pane-list \.pick-list > li:not\(\.pick-create\) \{[^}]*background: var\(--color-surface\);\s*box-shadow: inset 0 0 0 1px var\(--color-line\);/,
  )
  expect(components).not.toContain('.status-badge::before')

  // 自动收起只按「预览打开 + 展开侧栏等价容器窄于 --container-panes」判断，不再维护正文栏收放的回差阈值。
  const shell = readFileSync(join(web, 'components/DeskShell.tsx'), 'utf8')
  expect(shell).toContain("length('--container-panes')")
  expect(shell).toContain("length('--spacing-sidebar')")
  expect(shell).toContain('main.clientWidth - open < panesFloor')
  expect(shell).not.toMatch(/744|600|--container-ship-fold/)
})

test('正文栏页头、图标按钮与抽屉开关共用头部和控件尺寸令牌', () => {
  const components = readFileSync(join(styles, 'components.css'), 'utf8')
  const rule = (selector: string) => components.match(new RegExp(`${selector} \\{([^}]*)\\}`))?.[1] ?? ''

  expect(rule('.pane-doc-ship .ship-head')).toMatch(/height: var\(--spacing-head\);/)
  expect(rule('.pane-doc-ship .ship-head')).toMatch(/padding: 0 var\(--spacing-head-inset\);/)
  expect(rule('.icon-btn')).toMatch(/width: var\(--spacing-control-sm\);/)
  expect(rule('.icon-btn')).toMatch(/height: var\(--spacing-control-sm\);/)
  expect(rule('.pane-list-toggle')).toMatch(
    /top: calc\(\(var\(--spacing-head\) - var\(--spacing-control-sm\)\) \/ 2\);/,
  )
  expect(rule('.pane-list-toggle')).toMatch(/left: var\(--spacing-head-inset\);/)
  expect(components).toMatch(
    /\.panes:not\(\.panes-stage\):has\(\.ship-head\) \.pane-preview \{\s*top: var\(--spacing-head\);/,
  )
  expect(components).toMatch(
    /\.panes\.is-list-open \.channel-spine \{\s*padding: 0 --spacing\(3\) 0 var\(--spacing-head-lead\);/,
  )
  expect(components).toMatch(/\.panes\.is-list-open \.channel-spine-row \{\s*min-height: var\(--spacing-head\);/)
  expect(components).toMatch(
    /\.pane-doc-ship \.ship-head-lead \{\s*padding-left: var\(--spacing-head-lead\);/,
  )
})

test('暗色文字和输入框边界达到对比度底线', () => {
  const theme = readFileSync(join(styles, 'theme.css'), 'utf8')

  function darkOklch(name: string): [number, number, number] {
    const declaration = theme.match(new RegExp(`--${name}:\\s*([^;]+);`))?.[1] ?? ''
    const matches = [...declaration.matchAll(/oklch\(\s*([\d.]+)%\s+([\d.]+)\s+([\d.]+)\s*\)/g)]
    const value = matches.at(-1)
    if (!value) throw new Error(`缺少 ${name} 的 OKLCH 色值`)
    return [Number(value[1]) / 100, Number(value[2]), Number(value[3])]
  }

  function luminance(color: [number, number, number]) {
    const [lightness, chroma, hue] = color
    const angle = (hue * Math.PI) / 180
    const a = chroma * Math.cos(angle)
    const b = chroma * Math.sin(angle)
    const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3
    const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3
    const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3
    const rgb = [
      4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
      -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
      -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
    ].map((channel) => Math.max(0, Math.min(1, channel)))
    return 0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!
  }

  function contrast(foreground: string, background: string) {
    const a = luminance(darkOklch(foreground))
    const b = luminance(darkOklch(background))
    return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05)
  }

  expect(contrast('color-faint', 'color-card')).toBeGreaterThanOrEqual(4.5)
  expect(contrast('color-muted', 'color-card')).toBeGreaterThanOrEqual(4.5)
  expect(contrast('color-line-strong', 'color-surface')).toBeGreaterThanOrEqual(3)
  expect(contrast('color-line-strong', 'color-card')).toBeGreaterThanOrEqual(3)
})

test('字体栈令牌集中在主题，按 HTML lang 标记切换中英文引号字体', () => {
  const theme = readFileSync(join(styles, 'theme.css'), 'utf8')
  const base = readFileSync(join(styles, 'base.css'), 'utf8')
  const components = readFileSync(join(styles, 'components.css'), 'utf8')
  const preview = readFileSync(join(styles, 'preview-web-platforms.css'), 'utf8')

  // 字体栈只在 theme.css 定义一份，其他样式只引用令牌。
  expect(theme).toMatch(/--font-latin-sans:[^;]*"Hiragino Sans GB", "PingFang SC"/)
  expect(theme).toMatch(/--font-latin-serif:[^;]*"Songti SC", "STSong"/)
  expect(theme).toMatch(/--font-sans:\s*var\(--font-latin-sans\)/)
  expect(theme).toMatch(/--font-serif:\s*var\(--font-latin-serif\)/)
  expect(theme).toMatch(/--font-sans-zh:\s*"onebis CJK Punctuation",\s*var\(--font-latin-sans\)/)
  expect(theme).toMatch(/--font-serif-zh:\s*"onebis CJK Punctuation",\s*var\(--font-latin-serif\)/)
  expect(theme).toMatch(/--font-mono:[^;]*"Hiragino Sans GB", "PingFang SC"/)
  expect(theme).toMatch(/--font-preview-title-zh:\s*"Hiragino Sans GB", "PingFang SC"/)
  expect(theme).toMatch(/--font-preview-title-en:\s*system-ui, -apple-system/)
  expect(theme).toMatch(/--font-preview-body-zh:\s*"mp-quote", "Hiragino Sans GB", "PingFang SC"/)
  expect(theme).toMatch(/--font-preview-body-en:\s*"mp-quote", system-ui, -apple-system/)
  expect(base).not.toMatch(/"(?:Hiragino Sans GB|PingFang SC|Songti SC)"/)
  expect(components).not.toMatch(/"(?:Hiragino Sans GB|PingFang SC|Songti SC)"/)

  // 中文标记把弯引号交给只覆盖引号的字体别名，英文标记（包括页面里的英文片段）回到西文优先栈。
  expect(theme).toMatch(/@font-face\s*\{\s*font-family:\s*"onebis CJK Punctuation";[\s\S]*?unicode-range:\s*U\+2018-2019, U\+201C-201D;/)
  expect(base).toMatch(/\[lang\|="zh" i\]\s*\{\s*--font-sans:\s*var\(--font-sans-zh\);\s*--font-serif:\s*var\(--font-serif-zh\);\s*font-family:\s*var\(--font-sans-zh\);/)
  expect(base).toMatch(/\[lang\|="en" i\]\s*\{\s*--font-sans:\s*var\(--font-latin-sans\);\s*--font-serif:\s*var\(--font-latin-serif\);\s*font-family:\s*var\(--font-latin-sans\);/)

  expect(components).toMatch(/--preview-title-font:\s*var\(--font-preview-title-zh\)/)
  expect(components).toMatch(/--preview-body-font:\s*var\(--font-preview-body-zh\)/)
  expect(components).toMatch(/\.preview-article:lang\(en\)\s*\{\s*--preview-title-font:\s*var\(--font-preview-title-en\);\s*--preview-body-font:\s*var\(--font-preview-body-en\);/)
  expect(components).toMatch(/\.outbox-platform-preview\s*\{\s*--preview-body-font:\s*var\(--font-preview-body-zh\);/)
  expect(components).toMatch(/\.outbox-platform-preview:lang\(en\)\s*\{\s*--preview-body-font:\s*var\(--font-preview-body-en\);/)
  expect(preview).toContain('font-family: var(--font-sans)')
})

test('onebis 组件不再写死像素动效和查询宽度', () => {
  const sources = walk(web).map((path) => readFileSync(path, 'utf8')).join('\n')
  expect(sources).not.toMatch(/duration-\[/)
  expect(sources).not.toMatch(/ease-\[/)
  expect(sources).not.toMatch(/max-width:\s*\d+px/)
  expect(sources).not.toMatch(/--list-width|--preview-width|--pack-label|--width-dialog-/)
  expect(sources).toContain('--breakpoint-lg')
  expect(sources).not.toContain('--breakpoint-narrow')
  expect(sources).not.toContain('68.75rem')
  expect(sources).toContain('duration-(--duration-exp-fast)')
  expect(sources).toContain('ease-(--ease-exp-fast)')
  expect(sources).toContain('max-w-dialog')
  expect(sources).not.toMatch(/\b(?:24|28|36|44)rem\b/)
  expect(sources).not.toMatch(/bg-ink\/(?:5|8)/)
})

test('工作室按钮与导航行收口到 8 像素，菜单浮层 12 像素、内行 8 像素，胶囊主操作保留', () => {
  const theme = readFileSync(join(styles, 'theme.css'), 'utf8')
  const components = readFileSync(join(styles, 'components.css'), 'utf8')
  const button = readFileSync(join(web, 'ui/Button.tsx'), 'utf8')
  const menu = readFileSync(join(web, 'ui/Menu.tsx'), 'utf8')
  const rule = (selector: string) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const matches = components.matchAll(new RegExp(`(?:^|\\n)${escaped}(?=[ ,\\n])`, 'g'))
    return [...matches]
      .map((match) => {
        const brace = components.indexOf('{', match.index)
        return brace < 0 ? '' : components.slice(brace + 1, components.indexOf('}', brace))
      })
      .join('\n')
  }

  expect(theme).toContain('--radius-track: 0.5rem;')
  expect(theme).toContain('--radius-card: 0.75rem;')
  expect(button).toContain("sm: 'h-6.5 rounded-track px-2.5 text-xs'")
  expect(button).toContain("md: 'h-7.5 rounded-track px-3 text-sm'")
  expect(button).not.toContain('rounded-mark')
  expect(menu).toContain('rounded-track px-2.5')

  for (const selector of [
    '.desk-sidebar-link',
    '.desk-rail-pill',
    '.desk-sidebar-toggle',
    '.desk-side-chip',
    '.channel-spine-kit',
    '.channel-kit-item',
    '.skills-item',
    '.skills-file-btn',
    '.mcp-flow-cap-row',
    '.mcp-host-row',
    '.icon-btn',
    '.check-trigger',
    'button.status-picker-trigger',
    '.select-menu-trigger:not(.desk-side-chip)',
    '.code-block-action',
    '.llm-pick',
    '.ship-save-status',
    '.find-bar-input',
    '.find-bar-toggle',
    '.find-bar-action',
    '.search-overlay-field',
    '.search-overlay-hit',
    '.revision-tool',
    '.revision-name-input',
    '.capability-rail__add',
    '.capability-filter-clear',
    '.capability-filter-reset',
  ]) {
    expect(rule(selector), selector).toContain('border-radius: var(--radius-track);')
  }
  expect(rule('button')).toContain('border-radius: var(--radius-track);')
  expect(rule('.llm-mode-seg')).toContain('border-radius: var(--radius-track);')
  expect(rule('.menu-popup')).toContain('border-radius: var(--radius-card);')
  expect(rule('.menu-popup')).toContain('--list-shape: calc(var(--radius-card) - --spacing(1));')
  expect(rule('.ship-save-detail')).toContain('border-radius: var(--radius-card);')
  expect(rule('.llm-write-pop')).toContain('border-radius: var(--radius-card);')
  for (const selector of ['.skills-file-list', '.mcp-flow-cap-stack', '.mcp-host-stack']) {
    expect(rule(selector), selector).toContain('border-radius: var(--radius-card);')
  }

  // 嵌套在 8 像素轨道、工具栏和字段卡里的紧凑子项保持 6 像素；AI 成稿胶囊主操作保留。
  for (const selector of ['.seg__item', '.llm-mode', '.pick-outline-item']) {
    expect(rule(selector), selector).toContain('border-radius: var(--radius-sm);')
  }
  expect(rule('.llm-choice label')).toContain('border-radius: var(--radius-sm);')
  expect(rule('.ai-draft-button')).toContain('border-radius: var(--radius-full);')
  expect(rule('.image-actions')).toContain('border-radius: var(--radius-full);')
})

test('今日页四块数字按层级缩小并依次收停，稿件总数最晚停', () => {
  const components = readFileSync(join(styles, 'components.css'), 'utf8')
  const theme = readFileSync(join(styles, 'theme.css'), 'utf8')
  const token = (name: string) => new RegExp(`--${name}:\\s*([^;]+);`).exec(theme)?.[1].trim() ?? ''
  const block = (selector: string) => new RegExp(`${selector.replaceAll('.', '\\.')} \\{([^}]*)\\}`).exec(components)?.[1] ?? ''

  expect(theme).toMatch(/@property --home-count \{\n\s*syntax: "<integer>";\n\s*inherits: false;\n\s*initial-value: 0;\n\}/)
  expect(components).not.toContain('@property --home-count')
  const sizes = ['text-home-count', 'text-home-count-strong', 'text-home-count-secondary', 'text-home-count-neutral']
    .map((name) => parseFloat(token(name)))
  expect(sizes).toEqual([68, 56, 42, 40])
  expect(new Set(sizes).size).toBe(4)

  expect(token('duration-home-count-total')).toBe('var(--duration-progress)')
  expect(token('duration-progress')).toBe('1.15s')
  const durations = ['duration-home-count-writing', 'duration-home-count-awaiting', 'duration-home-count-published']
    .map((name) => parseFloat(token(name)))
  expect(durations).toEqual([550, 720, 900])
  expect(new Set(durations).size).toBe(3)
  expect(Math.max(...durations)).toBeLessThan(parseFloat(token('duration-progress')) * 1000)

  for (const [tone, size, duration] of [
    ['primary', 'text-home-count', 'duration-home-count-total'],
    ['neutral', 'text-home-count-neutral', 'duration-home-count-writing'],
    ['secondary', 'text-home-count-secondary', 'duration-home-count-awaiting'],
    ['strong', 'text-home-count-strong', 'duration-home-count-published'],
  ] as const) {
    const variant = block(`.home-state-${tone}`)
    expect(variant, tone).toContain(`--home-count-size: var(--${size});`)
    expect(variant, tone).toContain(`--home-count-duration: var(--${duration});`)
  }
  expect(block('.home-state-count')).toContain('font-size: var(--home-count-size);')
  expect(block('.home-count-digits::before')).toContain('animation: home-count-up var(--home-count-duration) var(--ease-progress) both;')
  expect(components).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\n\s*\.home-count-digits::before \{ animation: none; \}/)
})
