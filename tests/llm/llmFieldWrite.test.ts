import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, expect } from 'vitest'
import { collectMaterials } from '../../src/llm/context.ts'
import { messagesForGenerate } from '../../src/llm/api.ts'
import { LlmFieldWrite, reviewHunks, writePopoverModel } from '../../web/src/components/LlmFieldWrite.tsx'
import { WritePopover } from '../../web/src/editor/WritePopover.tsx'
import { copyZh } from '../../web/src/lib/copy/zh.ts'
import { LocaleProvider } from '../../web/src/lib/locale.tsx'
import { defaultWriteSchemeIds } from '../../src/llm/schemes.ts'
import { readWriteSchemeIds, rememberWriteSchemeIds } from '../../web/src/lib/llmWritePreferences.ts'
import { createStagedArticle } from '../stagedArticle.ts'

const root = path.dirname(fileURLToPath(import.meta.url))

/** Base UI 弹层经 Portal 不进 SSR 标记；表单内容直接渲染 WritePopover，与组件共用 writePopoverModel。 */
function renderForm(opts: {
  field: string
  value: string
  preferenceKey: string
  schemeIds?: string[]
  instruction?: string
}): string {
  const schemeIds = opts.schemeIds ?? readWriteSchemeIds(`${opts.preferenceKey}@03`)
  const model = writePopoverModel(opts.field, opts.value, schemeIds)
  return renderToStaticMarkup(
    createElement(LocaleProvider, null, createElement(WritePopover, {
      popId: 'probe',
      askRef: null,
      instruction: opts.instruction ?? '',
      disabled: false,
      canWrite: model.canWrite,
      value: opts.value,
      preferenceKey: opts.preferenceKey,
      schemeIds,
      plannedSummary: model.plannedSummary,
      skippedSummary: model.skippedSummary,
      maxSlots: model.maxSlots,
      decision: model.decision,
      hintFor: null,
      onInstruction: () => {},
      onSchemeIds: () => {},
      onHint: () => {},
      onSubmit: () => {},
    })),
  )
}

test('字段按钮写稿，写完后采用是主按钮', () => {
  const html = renderToStaticMarkup(
    createElement(LocaleProvider, null, createElement(LlmFieldWrite, {
      articleId: '03',
      stage: '起草',
      field: '段落',
      preferenceKey: 'body.paragraph',
      value: '旧句。',
      disabled: false,
      onAccept: () => {},
    })),
  )
  expect(html).toMatch(/llm-write-trigger/)
  expect(html).toMatch(/>?写稿/)
  const form = renderForm({ field: '段落', value: '旧句。', preferenceKey: 'body.paragraph', schemeIds: defaultWriteSchemeIds() })
  expect(form).toMatch(/写作要求/)
  expect(form).toMatch(/例如：按大纲第三节写，不超过两句/)
  expect(form).toMatch(/llm-ask-row/)
  expect(form).toMatch(/写作方式（可多选）/)
  expect(form).toMatch(/勾选的方式会同时执行/)
  expect(form).toMatch(/当前会同时执行：理清/)
  expect(form).toMatch(/role="checkbox"[^>]*class="control-checkbox"/)
  expect(form).toMatch(/aria-label="理清"/)
  expect(form).toMatch(/aria-describedby=/)
  expect(form).toMatch(/class="llm-scheme"/)
  expect(form).toMatch(/表达清楚/)
  expect(form).toMatch(/理清/)
  expect(form).toMatch(/缩写/)
  expect(form).toMatch(/补解释/)
  expect(form).toMatch(/改语病/)
  expect(form.includes('换角度')).toBe(false)
  expect(form.includes('可空')).toBe(false)
  expect(form.includes('这一格要写成什么样')).toBe(false)
  expect(form.includes('没有特别要求')).toBe(false)
  expect(form).toMatch(/type="submit"[^>]*>写稿</)
  const src = readFileSync(path.join(root, '../../web/src/components/LlmFieldWrite.tsx'), 'utf8')
  expect(src).toMatch(/llm-write-pop/)
  expect(src).toMatch(/copy\.write\.thinking/)
  expect(src).toMatch(/copy\.write\.stop/)
  expect(src).toMatch(/copy\.write\.regenerate/)
  expect(src).toMatch(/copy\.cancel/)
  expect(src).toMatch(/copy\.write\.apply/)
  expect(src).toMatch(/copy\.write\.schemes/)
  expect(copyZh.write.thinking).toBe('思考过程')
  expect(copyZh.write.stop).toBe('停止')
  expect(copyZh.write.regenerate).toBe('重新生成')
  expect(copyZh.cancel).toBe('取消')
  expect(copyZh.write.apply).toBe('采用')
  expect(copyZh.write.schemes).toBe('方案')
  expect(src.includes('不能选用')).toBe(false)
  expect(src.includes('listedWriteSchemes')).toBe(false)
  expect(src).toMatch(/runnableWriteSchemes/)
  expect(src).toMatch(/schemes: nextSlots/)
  expect(src).toMatch(/copy\.write\.requirement/)
  expect(src).toMatch(/copy\.write\.replaceNote/)
  expect(copyZh.write.ask).toBe('写作要求')
  expect(copyZh.write.replaceNote).toBe('采用后会替换当前内容')
  expect(src).toMatch(/variant="primary"/)
  expect(src).toMatch(/llm-write-status/)
  expect(src.includes('llm-scheme-on')).toBe(false)
  expect(src.includes('lockLast')).toBe(false)
  expect(src).toMatch(/onOpenChange/)
  expect(src.includes('draftIssues')).toBe(false)
  expect(src).toMatch(/llm-review/)
  expect(src).toMatch(/instruction/)
  expect(src).toMatch(/llm-picks/)
  expect(src).toMatch(/onDelta: \(delta, index/)
  expect(src).toMatch(/role="tabpanel"/)
  expect(src).toMatch(/aria-controls/)
  expect(src).toMatch(/onPointerDown/)
  expect(src).toMatch(/llm-write-body/)
  expect(src).toMatch(/WRITE_LABEL/)
  expect(src).toMatch(/VIEW_LABEL/)
  expect(src).toMatch(/phase === 'writing'/)
  expect(src.includes('GENERATE_LABEL')).toBe(false)
  expect(src.includes('writeChoiceCount')).toBe(false)
  expect(src.includes("phase !== 'idle'")).toBe(false)
  expect(src.includes('候选 ${')).toBe(false)
  expect(src.includes('方案一')).toBe(false)
  expect(src.includes('>写<')).toBe(false)
  expect(src.includes('用模型写')).toBe(false)
  expect(src.includes('草稿')).toBe(false)
  expect(src.includes('你的要求')).toBe(false)
  expect(src.includes('第一份')).toBe(false)
  expect(src.includes('用这份')).toBe(false)
})

test('只有审阅生成稿才计算当前正文差异', () => {
  const value = '旧句。'.repeat(1000)
  expect(reviewHunks('idle', value, '')).toEqual([])
  expect(reviewHunks('writing', value, '')).toEqual([])
  expect(reviewHunks('review', '旧句。', '新句。')).toEqual([
    { at: 0, del: '旧句。', ins: '新句。' },
  ])
})

test('按篇收集上游材料，生成时带上文章编号', () => {
  const article = createStagedArticle('_studio-llm-materials')
  try {
    const notes = path.join(path.dirname(article.sourcePath), 'notes')
    mkdirSync(notes, { recursive: true })
    writeFileSync(path.join(notes, 'brief.md'), '# 题目\n\n## 中心问题\n\n本地模型不常驻。\n')
    const rows = collectMaterials(article.id)
    expect(rows.some((row) => row.title === '命题' && row.text.includes('不常驻'))).toBeTruthy()
    const messages = messagesForGenerate(
      JSON.stringify({
        articleId: article.id,
        stage: '初稿',
        field: '段落',
        currentText: '',
        instruction: '按命题写。',
        neighbors: { before: '开篇已写。' },
      }),
      '系统',
    )
    expect(messages[1]?.content ?? '').toMatch(/<source name="命题"/)
    expect(messages[1]?.content ?? '').toMatch(/不常驻/)
    expect(messages[1]?.content ?? '').toMatch(/<request>\n按命题写。/)
    expect(messages[1]?.content ?? '').toMatch(/<before>\n开篇已写。/)
  } finally {
    article.cleanup()
  }
})

test('命题、大纲和正文栏不进入表达比较', () => {
  for (const field of ['命题', '大纲', '段落']) {
    const html = renderForm({ field, value: '旧句。', preferenceKey: 'body.paragraph', schemeIds: defaultWriteSchemeIds() })
    expect(html.includes('命题比较')).toBe(false)
    expect(html.includes('论证比较')).toBe(false)
    expect(html.includes('表达比较')).toBe(false)
    expect(html.includes('主要差异')).toBe(false)
  }
})

test('比较只采用当前方案，重试与保留都不写回', () => {
  const src = readFileSync(path.join(root, '../../web/src/components/LlmFieldWrite.tsx'), 'utf8')
  expect(src).toMatch(/copy\.write\.mainDiff/)
  expect(src).toMatch(/llm-diff/)
  expect(src).toMatch(/copy\.write\.rejectRetry/)
  expect(src).toMatch(/copy\.write\.keepCurrent/)
  expect(copyZh.write.mainDiff('这一处')).toBe('主要差异：这一处')
  expect(copyZh.write.rejectRetry).toBe('都不采用，补充要求后重试')
  expect(copyZh.write.keepCurrent).toBe('保留当前稿')
  expect(src).toMatch(/slice\(0, maxSlots\)/)
  expect(src).toMatch(/selectedWriteSchemes\(schemeIds\)\.map\(\(row\) => row\.id\)/)
  expect(src).toMatch(/instruction: extra/)
  expect(src).toMatch(/onAccept\(text\)/)
  expect(src).toMatch(/const text = acceptText/)
  expect(src).toMatch(/appendRevision/)
  expect(src).toMatch(/copy\.write\.proposalUpdate/)
  expect(src).toMatch(/copy\.write\.askChanges/)
  expect(src).toMatch(/copy\.write\.rejectOne/)
  expect(copyZh.write.proposalUpdate).toBe('待更新，采用后写入当前字段')
  expect(copyZh.write.askChanges).toBe('继续修改')
  expect(copyZh.write.rejectOne).toBe('丢弃这条')
})

test('空栏时改语病仍列出，但不能选用', () => {
  const html = renderForm({ field: '标题', value: '', preferenceKey: 'head.title', schemeIds: defaultWriteSchemeIds() })
  expect(html).toMatch(/改语病/)
  expect(html).toMatch(/只修改语病、标点和表达不清的句子，请先写下文字，再选用这一项/)
  expect(html).toMatch(/role="checkbox"[^>]*aria-disabled="true"[^>]*class="control-checkbox"/)
  expect(html.includes('改语病需要栏位里已有文字')).toBe(false)
  expect(html.includes('因此浮层仍列出')).toBe(false)
})

function useLocalStorage(): () => void {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage')
  const values = new Map<string, string>()
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    },
  })
  return () => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous)
    else delete (globalThis as { localStorage?: unknown }).localStorage
  }
}

function renderStyleForm(ids: string[]): string {
  rememberWriteSchemeIds('标题@03', ids)
  return renderForm({ field: '标题', value: '旧标题。', preferenceKey: '标题' })
}

test('表达比较只在作者勾了至少两种写作方式时出现', () => {
  const restore = useLocalStorage()
  try {
    const one = renderStyleForm(['clarify'])
    expect(one.includes('表达比较')).toBe(false)
    expect(one.includes('主要差异')).toBe(false)
    expect(one).toMatch(/当前会同时执行：理清/)

    const two = renderStyleForm(['clarify', 'shorten'])
    expect(two).toMatch(/表达比较/)
    expect(two).toMatch(/最多同时比较 2 个方案/)
    expect(two).toMatch(/当前会同时执行：理清 · 缩写/)
  } finally {
    restore()
  }
})

test('写作方式可任意勾选，超出份数只提示不禁用', () => {
  const restore = useLocalStorage()
  try {
    const html = renderStyleForm(['clarify', 'shorten', 'explain', 'plain'])
    expect(html.includes('disabled=')).toBe(false)
    expect(html).toMatch(/当前会同时执行：理清 · 缩写/)
    expect(html).toMatch(/本次先生成前 2 份，其余已勾选的方式会在取消前面某一项后依次补上：补解释 · 更直白/)
    expect(html.includes('已达上限')).toBe(false)
  } finally {
    restore()
  }
})

test('非决策栏不设份数上限，勾几种就出几种', () => {
  const restore = useLocalStorage()
  try {
    rememberWriteSchemeIds('body.paragraph@03', ['clarify', 'shorten', 'explain', 'plain', 'neighbors'])
    const html = renderForm({ field: '段落', value: '旧句。', preferenceKey: 'body.paragraph' })
    expect(html.includes('disabled=')).toBe(false)
    expect(html).toMatch(/当前会同时执行：理清 · 缩写 · 补解释 · 更直白 · 接前后/)
    expect(html.includes('llm-scheme-trim')).toBe(false)
    expect(html.includes('表达比较')).toBe(false)
  } finally {
    restore()
  }
})

test('写作方式的说明显示在浮层底部，不再盖住其它选项', () => {
  const html = renderForm({ field: '段落', value: '', preferenceKey: 'body.paragraph', schemeIds: defaultWriteSchemeIds() })
  expect(html).toMatch(/llm-scheme-hintbar/)
  expect(html).toMatch(/指向或聚焦一种写作方式时，这里显示它的作用/)
  expect(html).toMatch(/class="llm-scheme-hint" role="tooltip"/)
})
