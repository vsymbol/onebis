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

test('Onebis 样式只在主题里写色值，组件里的间距走 Tailwind 刻度', () => {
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
  expect(theme).toContain('--canvas-wash-color:')
  expect(theme).toContain('var(--canvas-wash-rail)')
  expect(theme).toContain('var(--canvas-wash-list)')
  expect(theme).toContain('var(--canvas-wash-bottom)')
  expect(theme).not.toMatch(/--canvas-wash-(?:rail|list|bottom):\s*light-dark\(\d+%,\s*\d+%\)/)
  expect(theme.match(/--canvas-wash:/g)).toHaveLength(2)
  expect(theme.match(/radial-gradient\(/g)).toHaveLength(3)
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
  expect(base).not.toContain('::-webkit-scrollbar')
  expect(base).toContain('scrollbar-color: transparent transparent')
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

test('稿件台工作区按现有栏宽封顶，画布洗色随工作区居中', () => {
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
  expect(theme).toContain('--container-ship-fold: 600px;')
  expect(theme).toContain('--container-ship-unfold: 744px;')
  expect(theme).toContain('--container-desk: calc(var(--spacing-sidebar) + var(--container-workspace));')
  expect(theme).toContain('--desk-origin: max(0px, calc(50% - var(--container-desk) / 2));')
  expect(theme).toContain('var(--desk-origin) + 2.5rem')
  expect(theme).toContain('var(--desk-origin) + var(--desk-inset) + 9rem')
  expect(theme).toContain('var(--desk-origin) + var(--desk-inset) + 0.75rem')
  expect(desk).toContain('grid-template-columns: minmax(0, var(--container-desk));')
  expect(desk).toContain('justify-content: center;')
  expect(desk).toContain('background-image: var(--canvas-wash);')
  expect(components).toMatch(/\.body-edit \{[^}]*width: min\(100%, var\(--container-sheet\)\);/)

  // 四栏窄于 1500 时缺口从预览/稿单按 6:4 收；中栏内部的外距与块名槽按 ship-doc 宽度单独收，不写第二套断点。
  const panes = /(?:^|\n)\.panes \{([^}]*)\}/.exec(components)?.[1] ?? ''
  expect(panes).toContain('--pane-deficit: max(0px, calc(var(--container-workspace) - 100cqw));')
  expect(panes).toMatch(/--pane-preview-target:[\s\S]*?var\(--pane-deficit\) \* 0\.6/)
  expect(panes).toMatch(/--pane-list-target:[\s\S]*?var\(--pane-deficit\) \* 0\.4/)
  expect(components).toContain('--ship-gutter: calc(var(--ship-label-w) + var(--ship-label-gap));')
  expect(components).toMatch(
    /@container desk \(width >= theme\(--container-panes\)\) and \(width < theme\(--container-workspace\)\) \{[\s\S]*?\.panes:not\(\.panes-stage\) \.ship-scroll \{[\s\S]*?--ship-squeeze: clamp\([\s\S]*?var\(--container-sheet\) \+ --spacing\(16\) - 100cqw/,
  )

  const shell = readFileSync(join(web, 'components/DeskShell.tsx'), 'utf8')
  expect(shell).toContain("length('--container-ship-fold')")
  expect(shell).toContain("length('--container-ship-unfold')")
  expect(shell).not.toMatch(/< 744|< 600/)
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
  expect(theme).toMatch(/--font-sans-zh:\s*"Onebis CJK Punctuation",\s*var\(--font-latin-sans\)/)
  expect(theme).toMatch(/--font-serif-zh:\s*"Onebis CJK Punctuation",\s*var\(--font-latin-serif\)/)
  expect(theme).toMatch(/--font-mono:[^;]*"Hiragino Sans GB", "PingFang SC"/)
  expect(theme).toMatch(/--font-preview-title-zh:\s*"Hiragino Sans GB", "PingFang SC"/)
  expect(theme).toMatch(/--font-preview-title-en:\s*system-ui, -apple-system/)
  expect(theme).toMatch(/--font-preview-body-zh:\s*"mp-quote", "Hiragino Sans GB", "PingFang SC"/)
  expect(theme).toMatch(/--font-preview-body-en:\s*"mp-quote", system-ui, -apple-system/)
  expect(base).not.toMatch(/"(?:Hiragino Sans GB|PingFang SC|Songti SC)"/)
  expect(components).not.toMatch(/"(?:Hiragino Sans GB|PingFang SC|Songti SC)"/)

  // 中文标记把弯引号交给只覆盖引号的字体别名，英文标记（包括页面里的英文片段）回到西文优先栈。
  expect(theme).toMatch(/@font-face\s*\{\s*font-family:\s*"Onebis CJK Punctuation";[\s\S]*?unicode-range:\s*U\+2018-2019, U\+201C-201D;/)
  expect(base).toMatch(/\[lang\|="zh" i\]\s*\{\s*--font-sans:\s*var\(--font-sans-zh\);\s*--font-serif:\s*var\(--font-serif-zh\);\s*font-family:\s*var\(--font-sans-zh\);/)
  expect(base).toMatch(/\[lang\|="en" i\]\s*\{\s*--font-sans:\s*var\(--font-latin-sans\);\s*--font-serif:\s*var\(--font-latin-serif\);\s*font-family:\s*var\(--font-latin-sans\);/)

  expect(components).toMatch(/--preview-title-font:\s*var\(--font-preview-title-zh\)/)
  expect(components).toMatch(/--preview-body-font:\s*var\(--font-preview-body-zh\)/)
  expect(components).toMatch(/\.preview-article:lang\(en\)\s*\{\s*--preview-title-font:\s*var\(--font-preview-title-en\);\s*--preview-body-font:\s*var\(--font-preview-body-en\);/)
  expect(components).toMatch(/\.outbox-platform-preview\s*\{\s*--preview-body-font:\s*var\(--font-preview-body-zh\);/)
  expect(components).toMatch(/\.outbox-platform-preview:lang\(en\)\s*\{\s*--preview-body-font:\s*var\(--font-preview-body-en\);/)
  expect(preview).toContain('font-family: var(--font-sans)')
})

test('Onebis 组件不再写死像素动效和查询宽度', () => {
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
