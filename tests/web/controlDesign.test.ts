import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'

const root = dirname(fileURLToPath(import.meta.url))
const web = join(root, '../../web/src')
const styles = join(web, 'styles')
const read = (rel: string) => readFileSync(join(web, rel), 'utf8')

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name)
    if (entry.isDirectory()) walk(path, out)
    else if (entry.name.endsWith('.tsx')) out.push(path)
  }
  return out
}

function luminance(hex: string) {
  const channels = [0, 2, 4].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255)
  const linear = channels.map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
  return 0.2126 * linear[0] + 0.7152 * linear[1] + 0.0722 * linear[2]
}

function contrast(a: string, b: string) {
  const [high, low] = [luminance(a), luminance(b)].sort((left, right) => right - left)
  return (high + 0.05) / (low + 0.05)
}

test('主题提供 2026.12 流蓝控件令牌，平台预览保留白色场景滑块', () => {
  const theme = readFileSync(join(styles, 'theme.css'), 'utf8')
  expect(theme).toContain('--color-accent: light-dark(#3558c8, #a9beff);')
  expect(theme).toContain('--color-accent-ink: light-dark(#2744a6, #c8d5ff);')
  expect(theme).toContain('--color-on-accent: light-dark(#ffffff, #13204a);')
  expect(theme).toContain('--color-accent-hover: light-dark(#4667d1, #bfd0ff);')
  expect(theme).toContain('--color-accent-press: light-dark(#5270d1, #d1ddff);')
  expect(theme).toContain('--color-accent-soft: light-dark(#e2eaff, #1f2b4d);')
  expect(theme).toContain('--color-control-field: light-dark(#eff3fa, #1a2131);')
  expect(theme).toContain('--color-control-track: light-dark(#e7edf8, #161c2a);')
  expect(theme).toContain('--color-control-selected: var(--color-accent);')
  expect(theme).toContain('--color-control-selected-fg: var(--color-on-accent);')
  const preview = theme.slice(theme.indexOf('.phone,\n.feed-card'))
  expect(preview).toContain('--color-thumb: var(--color-surface);')
  expect(preview).toContain('--color-control-selected: var(--color-surface);')
  expect(preview).toContain('--color-control-selected-fg: var(--color-ink);')
})

test('流蓝主操作、悬浮与按下均达到 WCAG AA 对比度', () => {
  const pairs = [
    ['3558c8', 'ffffff'],
    ['4667d1', 'ffffff'],
    ['5270d1', 'ffffff'],
    ['2744a6', 'e2eaff'],
    ['a9beff', '13204a'],
    ['bfd0ff', '13204a'],
    ['d1ddff', '13204a'],
    ['c8d5ff', '1f2b4d'],
  ] as const
  for (const [background, foreground] of pairs) {
    expect(contrast(background, foreground), `${foreground} on ${background}`).toBeGreaterThanOrEqual(4.5)
  }
})

test('按钮与图标按钮使用流蓝 tonal 语义，清掉旧透明度主色和行内危险覆写', () => {
  const button = read('ui/Button.tsx')
  const icon = read('ui/IconButton.tsx')
  expect(button).toContain('bg-accent text-on-accent hover:bg-accent-hover active:bg-accent-press')
  expect(button).toContain('bg-accent-soft text-accent-ink hover:bg-accent-soft-hover')
  expect(button).toContain('hover:bg-accent-soft hover:text-accent-ink')
  expect(button).toContain('hover:bg-danger-soft')
  expect(button).toContain('dangerOutline:')
  expect(button).not.toContain('bg-accent/90')
  expect(icon).toContain("variant = 'ghost'")
  expect(read('pages/Mcp.tsx')).not.toContain('className="border-line-strong bg-surface"')
  expect(read('pages/Llm.tsx')).not.toContain('className="border-line-strong bg-surface"')
  const auth = read('lib/auth.tsx')
  expect(auth).toContain('<Button')
  expect(auth).not.toContain('bg-accent px-4 py-2')
})

test('全站开关与复选框收口到共享原件，旧开关类名与绕过实现清零', () => {
  const components = readFileSync(join(styles, 'components.css'), 'utf8')
  const tsx = walk(web)
  const source = tsx.map((file) => readFileSync(file, 'utf8')).join('\n')
  expect(source).not.toContain('type="checkbox"')
  for (const file of tsx) {
    if (file.endsWith('/ui/Switch.tsx')) continue
    expect(readFileSync(file, 'utf8'), file).not.toContain('role="switch"')
  }
  expect(components).not.toMatch(/\.toggle-switch\b|\.setting-switch\b|\.mcp-switch\b/)
  expect(components).toMatch(/\.control-switch\[aria-checked='true'\] \{\s*background: var\(--color-accent\);\s*\}/)
  expect(components).not.toMatch(/\.control-switch[^{]*\{[^}]*--color-published/)
  expect(components).toMatch(/\.control-checkbox\[data-checked\],\s*\.control-checkbox\[data-indeterminate\] \{\s*border-color: var\(--color-accent\);\s*background: var\(--color-accent\);\s*\}/)
  for (const file of ['pages/Skills.tsx', 'pages/Mcp.tsx', 'pages/Settings.tsx']) {
    expect(read(file), file).toContain("from '../ui/Switch.tsx'")
  }
  for (const file of ['components/PlatformRailDialog.tsx', 'components/LlmFieldWrite.tsx', 'editor/WritePopover.tsx', 'pages/LlmRemoteDialog.tsx']) {
    expect(read(file), file).toContain("from '../ui/Checkbox.tsx'")
  }
})

test('输入、下拉、分段与筛选标签共用流蓝控件皮肤，内嵌变体只通过局部变量覆盖', () => {
  const components = readFileSync(join(styles, 'components.css'), 'utf8')
  const input = read('ui/Input.tsx')
  expect(input).toContain('export const fieldControlClass')
  expect(input).toContain('border-transparent bg-control-field')
  expect(read('ui/TextArea.tsx')).toContain("import { fieldControlClass } from './Input'")
  expect(read('ui/TextArea.tsx')).not.toContain('bg-control-field')
  expect(read('components/ShortcutsDialog.tsx')).toContain("import { Input } from '../ui/Input'")
  expect(read('components/ShortcutsDialog.tsx')).not.toContain('<input')
  expect(read('components/CommandPalette.tsx')).toContain('fieldControlClass')
  expect(read('components/CommandPalette.tsx')).not.toContain('bg-control-field')
  expect(components).toMatch(/\.seg \{\s*display: flex;[\s\S]*?background: var\(--color-control-track\);/)
  expect(components).toMatch(/\.seg__item:is\(\[aria-current='page'\], \[aria-selected='true'\], \[aria-pressed='true'\]\) \{\s*background: var\(--color-control-selected\);[^}]*color: var\(--color-control-selected-fg\);\s*\}/)
  expect(components).toMatch(/\.find-bar-toggle\.is-on \{\s*border-color: var\(--color-accent\);\s*background: var\(--color-accent\);\s*color: var\(--color-on-accent\);\s*\}/)
  expect(components).toMatch(/\.llm-scheme:has\(\[data-checked\]\) \{\s*background: var\(--color-accent\);/)
  expect(components).toMatch(/\.select-menu-trigger:not\(\.desk-side-chip\) \{[^}]*background: var\(--select-bg, var\(--color-control-field\)\);/)
  expect(components).toMatch(/\.select-menu-trigger:not\(\.desk-side-chip\):not\(:disabled\):not\(\[data-popup-open\]\):hover \{\s*background: var\(--select-hover-bg, var\(--color-control-field-hover\)\);\s*\}/)
  expect(components).toMatch(/\.select-menu-trigger:not\(\.desk-side-chip\)\[data-popup-open\] \{\s*background: var\(--select-open-bg, var\(--color-surface\)\);/)
  expect(components).not.toContain(':not(.publish-info-row-select)')
  expect(components).not.toContain(':not(.ship-metric-select)')
})

test('分段悬浮按应用内与预览场景条分层，每处只通过局部变量覆盖', () => {
  const components = readFileSync(join(styles, 'components.css'), 'utf8')
  const segHover = /@media \(hover: hover\) and \(pointer: fine\) \{\s*\/\*[^*]*\*\/\s*\.seg__item:[^{]*:hover \{\s*z-index: 2;\s*color: var\(--seg-hover-color, var\(--color-ink\)\);\s*background-color: var\(--seg-hover-bg, var\(--color-accent-soft-hover\)\);\s*box-shadow: var\(--seg-hover-ring, none\);\s*\}/.exec(components)?.[0] ?? ''
  expect(segHover).not.toBe('')
  expect(segHover).not.toContain('var(--ring-hover)')
  const segSelectedHover = /\.seg \.seg__item:is\(\[aria-current='page'\], \[aria-selected='true'\], \[aria-pressed='true'\]\):not\(:focus-visible\):hover \{\n\s*([^\n]+)\n\s*\}/.exec(components)
  expect(segSelectedHover?.[1]).toBe('background-color: var(--seg-selected-hover-bg, var(--color-accent-hover));')
  expect(components).toMatch(/\.device-switch \{\s*--seg-hover-bg: transparent;\s*--seg-hover-ring: var\(--ring-hover\);\s*--seg-selected-hover-bg: var\(--color-control-selected\);\s*\}/)
  expect(components).toMatch(/\.device-channel-douyin \.device-switch,\n\.device-channel-wechat-channels \.device-switch,\n\.device-channel-x \.device-switch \{\s*--seg-hover-color: var\(--color-white\);\s*--seg-hover-ring: 0 0 0 --spacing\(0\.5\) color-mix\(in oklch, var\(--color-white\) 64%, transparent\);/)
  expect(components).not.toMatch(/\.device-channel-(?:douyin|wechat-channels|x) \.device-switch \.seg__item:not\([^{]*:hover/)
})

test('发布信息卡整卡悬浮描外框，行悬浮不描外框；行聚焦或下拉展开只在行底显示强调色指示线', () => {
  const components = readFileSync(join(styles, 'components.css'), 'utf8')
  const theme = readFileSync(join(styles, 'theme.css'), 'utf8')
  const focusRule = components.match(/\.publish-info-row:focus-within,\n\.publish-info-row:has\(\[data-popup-open\]\) \{([^}]*)\}/)?.[1] ?? ''
  expect(focusRule).toContain('box-shadow: var(--highlight-accent)')
  expect(focusRule).not.toContain('background')
  expect(theme).toContain('--highlight-accent: inset 0 -2px 0 var(--color-accent);')
  // 白卡上下内边距与行最小高各只写一份：标题中线、卡片和行高共用同一令牌，改行高不会再让标题掉队。
  expect(components).toMatch(/\.publish-info \{\s*\/\*[^*]*\*\/\s*--publish-card-pad-y: --spacing\(1\.5\);\s*--publish-row-min-h: --spacing\(13\.5\);\s*\/\*[^*]*\*\/\s*--publish-title-top: calc\(var\(--publish-card-pad-y\) \+ \(var\(--publish-row-min-h\) - var\(--field-label-line\)\) \/ 2\);\s*position: relative;\s*min-width: 0;\s*margin-left: var\(--ship-gutter\);\s*\}/)
  expect(theme).toContain('--radius-card: 0.75rem;')
  // 标签列固定 62 像素，不再按整组最长标签取 max-content；发布信息与发布记录的控件列同线。
  expect(components).toMatch(/\.publish-info-card \{\s*position: relative;\s*display: grid;\s*grid-template-columns: calc\(var\(--field-label-w\) \+ var\(--field-row-pad-x\)\) minmax\(0, 1fr\);\s*column-gap: var\(--field-col-gap\);\s*padding: var\(--publish-card-pad-y\) --spacing\(4\);\s*background: var\(--color-surface\);\s*border-radius: var\(--radius-card\);\s*box-shadow: inset 0 0 0 1px var\(--color-line\);\s*\}/)
  // 多行编辑卡和正文卡片共用同一档整卡悬浮外框，行自身不重复描边。
  expect(components).toMatch(/\.body-card:hover:not\(:focus-within\):not\(\.is-dragging\),\n\s*\.publish-info-card:hover:not\(:focus-within\) \{\s*z-index: 1;\s*box-shadow: var\(--ring-hover\);\s*\}/)
  expect(components).not.toMatch(/\.publish-info-row:hover[^{]*\{[^}]*box-shadow/)
  expect(components).not.toMatch(/\.image-note[^{]*:hover[^{]*\{[^}]*box-shadow/)
  expect(components).not.toContain('.image-note .field-row:focus-within')
  // 块名槽标题与卡内行标题（发布信息、发布记录、封面、生图说明、配图图注）共用同一套字：12 像素半粗、16.2 像素行高、次级墨色，比正文小一档。
  const labelType = components.match(/\.body-card-name,\s*\.publish-info-title,\s*\.body-col,\s*\.publish-info-row-label,\s*\.video-cover-label \{([^}]*)\}/)?.[1] ?? ''
  expect(labelType).toContain('color: var(--color-ink-2)')
  expect(labelType).toContain('font-size: var(--text-xs)')
  expect(labelType).toContain('font-weight: var(--font-weight-semibold)')
  expect(labelType).toContain('line-height: var(--field-label-line)')
  // 规格与字数提示比块名再低一档：11 像素常规、次级浅墨，不与 12 像素半粗字段名混成两级标题。
  const hintType = components.match(/\.body-card-name > span\.body-stats\.muted \{([^}]*)\}/)?.[1] ?? ''
  expect(hintType).toContain('color: var(--color-muted)')
  expect(hintType).toContain('font-weight: var(--font-weight-normal)')
  const hintBase = components.match(/\.body-stats \{([^}]*)\}/)?.[1] ?? ''
  expect(hintBase).toContain('font-size: var(--text-2xs)')
  expect(hintBase).toContain('line-height: var(--text-2xs--line-height)')
  const rowCount = components.match(/\.publish-info-row-count \{([^}]*)\}/)?.[1] ?? ''
  expect(rowCount).toContain('font-size: var(--text-2xs)')
  expect(components).toMatch(/\.body-col,\s*\.publish-info-row-label,\s*\.video-cover-label \{\s*min-width: 0;\s*margin: 0;\s*\}/)
  expect(components).not.toMatch(/^\.publish-info-row-label \{/m)
  expect(components).not.toMatch(/^\.body-col \{/m)
  expect(components).not.toContain('.image-note .field-row .body-col')
  // 纵向图注的标签贴着配图左缘和自身图注文字，不为凑行标题列单独缩进。
  expect(components).not.toContain('.body-figure-caption .body-col')
  expect(components).not.toContain('.body-figure-caption > .body-col')
  // 块名槽标题只留定位与右对齐，字号字重不在这里重复写。
  const titleSlot = components.match(/\.body-card-name,\s*\.publish-info-title \{([^}]*)\}/)?.[1] ?? ''
  expect(titleSlot).toContain('position: absolute')
  expect(titleSlot).toContain('top: --spacing(3.5)')
  expect(titleSlot).toContain('right: calc(100% + var(--ship-label-gap))')
  expect(titleSlot).toContain('width: var(--ship-label-w)')
  expect(titleSlot).toContain('text-align: right')
  expect(titleSlot).not.toContain('font-size')
  expect(titleSlot).not.toContain('white-space: nowrap')
  // 分组标题按首行行标题同中线落位；英文长标题在块名槽内换行，不撑进卡片。
  expect(components).toMatch(/^\.publish-info-title \{\s*top: var\(--publish-title-top\);\s*overflow-wrap: break-word;\s*\}/m)
  expect(components).toMatch(/\.publish-info-aside \{\s*position: absolute;\s*top: calc\(var\(--publish-title-top\) \+ var\(--field-label-line\) \+ --spacing\(0\.5\)\);/)
  expect(components).toMatch(/\.publish-info-row \{\s*position: relative;\s*grid-column: 1 \/ -1;\s*display: grid;\s*grid-template-columns: subgrid;\s*align-items: center;\s*min-width: 0;\s*min-height: var\(--publish-row-min-h\);\s*padding: var\(--field-row-pad-y\) var\(--field-row-pad-x\);\s*border-radius: var\(--radius-track\);\s*\}/)
  expect(components).not.toContain('.publish-info-single')
  expect(components).not.toMatch(/\.publish-info-row \{[^}]*background:/)
  expect(components).toMatch(/\.topic-chip \{[^}]*height: --spacing\(7\);[^}]*border-radius: var\(--radius-full\);[^}]*font-size: var\(--text-base\);[^}]*font-weight: var\(--font-weight-medium\);/)
  expect(components).toMatch(/\.topic-chip-input \{[^}]*flex: 1 1 --spacing\(18\);[^}]*min-width: --spacing\(16\);[^}]*height: --spacing\(7\);[^}]*font-size: var\(--text-base\);/)
  expect(components).not.toMatch(/\.publish-info-row:hover\s*\{/)
  expect(components).not.toMatch(/\.publish-info-row:hover[^{]*\{[^}]*box-shadow/)
  const inputRule = components.match(/\.publish-info-row \.ship-input \{([^}]*)\}/)?.[1] ?? ''
  expect(inputRule).toContain('border: 0')
  expect(inputRule).toContain('background: transparent')
  expect(inputRule).not.toContain('border-bottom')
  expect(components).toMatch(/\.publish-info-row \.ship-input:focus-visible \{\s*outline: none;\s*\}/)
  expect(components).toMatch(/\.publish-info-row \.select-menu-trigger\.publish-info-row-select \{\s*--select-bg: transparent;\s*--select-hover-bg: transparent;\s*--select-open-bg: var\(--color-fill\);/)
  const selectSkin = components.match(/\.publish-info-row \.select-menu-trigger\.publish-info-row-select \{([^}]*)\}/)?.[1] ?? ''
  expect(selectSkin).toContain('height: --spacing(9)')
  expect(selectSkin).toContain('border: 0')
  expect(selectSkin).toContain('border-radius: var(--radius-track)')
  expect(selectSkin).toContain('font-size: var(--text-base)')
  expect(components).toContain('.body-card {\n  position: relative;\n  display: flex;\n  flex-direction: column;\n  align-items: stretch;\n  min-width: 0;\n  row-gap: 0.6em;\n  margin: 0 0 0 var(--ship-gutter);\n  padding: --spacing(3.5) --spacing(4);\n  background: var(--color-surface);\n  border-radius: var(--radius-card);')
  expect(components).not.toContain('.ship-head-actions .manuscript-status')
  expect(components).toContain('.ship-statusbar .manuscript-status')
  // 发布记录一周数据：统计条聚焦只由所在发布信息行显示底部指示线，内格不再重复描边；指标名和值居中。
  expect(components).not.toContain('.ship-metric:focus-within')
  const metric = components.match(/\.ship-metric \{([^}]*)\}/)?.[1] ?? ''
  expect(metric).toContain('align-items: center')
  expect(metric).toContain('text-align: center')
  const metricInput = components.match(/\.ship-metric-input \{([^}]*)\}/)?.[1] ?? ''
  expect(metricInput).toContain('field-sizing: content')
  expect(metricInput).toContain('text-align: center')
  expect(metricInput).toContain('min-width: 1ch')
  expect(components).toMatch(/\.ship-metric \.select-menu-trigger\.ship-metric-select \{\s*--select-bg: transparent;\s*--select-hover-bg: transparent;\s*--select-open-bg: transparent;/)
  expect(components).toMatch(/\.ship-metric \.select-menu-trigger\.ship-metric-select \{[^}]*justify-content: center;/)
  expect(components).toMatch(/\.ship-metric \.select-menu-trigger\.ship-metric-select \.select-menu-value \{[^}]*text-align: center;/)
})

test('各平台发布信息共用同一套白卡与行组件，页面不再手写设置标记', () => {
  const primitive = read('components/PublishInfo.tsx')
  expect(primitive).toContain('className="publish-info-title"')
  expect(primitive).toContain('className="publish-info-card"')
  expect(primitive).not.toContain('publish-info-single')
  expect(primitive).not.toContain('PublishSettingsSingle')
  for (const file of ['components/PublishMetaFields.tsx', 'pages/DouyinDesk.tsx', 'pages/OutboxDesk.tsx', 'editor/WechatEditor.tsx']) {
    const source = read(file)
    expect(source, file).not.toContain('publish-info-single')
    expect(source, file).not.toContain('publish-info-card')
    expect(source, file).not.toContain('publish-info-title')
    expect(source, file).not.toContain('<Field.Root')
    expect(source, file).toMatch(/from '(\.\/|\.\.\/components\/)PublishInfo\.tsx'/)
    expect(source, file).toMatch(/PublishInfoRow|PublishInfoGroup/)
  }
})
