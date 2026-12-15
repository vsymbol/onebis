import { mkdirSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { test, expect } from 'vitest';
import { collectMaterials } from '../../src/llm/context.ts'
import { createStagedArticle } from '../stagedArticle.ts'

/** 建一篇带命题、素材与大纲的稿件。材料写在 notes/，正文是 content.json。 */
function stageMaterials(
  id: string,
  files: { brief?: string; evidence?: string; outline?: string; draft?: string },
) {
  const article = createStagedArticle(id)
  const notes = path.join(path.dirname(article.sourcePath), 'notes')
  if (files.brief != null) {
    mkdirSync(notes, { recursive: true })
    writeFileSync(path.join(notes, 'brief.md'), files.brief)
  }
  if (files.evidence != null) {
    mkdirSync(notes, { recursive: true })
    writeFileSync(path.join(notes, 'evidence.md'), files.evidence)
  }
  if (files.outline != null) {
    mkdirSync(notes, { recursive: true })
    writeFileSync(path.join(notes, 'outline.md'), files.outline)
  }
  if (files.draft != null) writeFileSync(article.sourcePath, files.draft)
  return article
}

const BRIEF = `# 题目

本地模型不常驻。

## 中心问题

空闲两分钟就卸载模型，再写就要重新加载，怎么把等待去掉？
`

const EVIDENCE = `# 证据

## E-01 空闲卸载的默认值

- 支撑的关键事实：空闲两分钟后卸载模型。
- 出处：src/llm/status.ts
- 摘录内容：空闲 120 秒后进程被 SIGTERM；再次生成前要重新加载权重。

## E-02 权重加载耗时

- 支撑的关键事实：冷加载耗时较长。
- 出处：local-llm/README.md
- 摘录内容：8B 8bit 权重约 8.45GB；冷加载最长 120 秒。
`

const OUTLINE = `# 大纲

## 选用的结构

先摆冷启动的体感，再拆空闲策略与常驻代价，最后收在会话级常驻。

## 各节

### 第一节：冷启动的体感

- 触发场景：写两分钟改一段。
- 拟用证据：E-01。

### 第二节：常驻的代价

- 触发场景：内存占用。
- 拟用证据：E-02。
`

test('只送命题摘要、大纲骨架与素材条目，不送初稿和定稿全文', () => {
  const article = stageMaterials('_studio-llm-context', {
    brief: BRIEF,
    evidence: EVIDENCE,
    outline: OUTLINE,
    draft: JSON.stringify({
      id: '_studio-llm-context',
      title: '本机模型不常驻',
      status: 'draft',
      digest: '空闲后从内存释放。',
      cover: { art: 'cover.png' },
      blocks: [{ type: 'paragraph', text: '写完就卸掉。' }],
    }),
  })
  try {
    const rows = collectMaterials(article.id)
    expect(rows.map((row) => row.title)).toEqual(['命题', '素材', '大纲'])
    expect(rows.some((row) => row.title === '初稿' || row.title === '定稿')).toBe(false)
    expect(rows.some((row) => row.text.includes('写完就卸掉'))).toBe(false)
    expect(rows.some((row) => row.text.includes('"blocks"'))).toBe(false)
  } finally {
    article.cleanup()
  }
})

test('命题摘要只取中心问题', () => {
  const article = stageMaterials('_studio-llm-context-brief', { brief: BRIEF })
  try {
    const rows = collectMaterials(article.id)
    const brief = rows.find((row) => row.title === '命题')!
    expect(brief).toBeTruthy()
    expect(brief.use ?? '').toMatch(/这一栏服务于同一条主线/)
    expect(brief.text).toMatch(/中心问题：空闲两分钟就卸载/)
    expect(brief.text.includes('本地模型不常驻')).toBe(false)
  } finally {
    article.cleanup()
  }
})

test('素材按条目送出标题与摘录内容', () => {
  const article = stageMaterials('_studio-llm-context-evidence', { brief: BRIEF, evidence: EVIDENCE })
  try {
    const rows = collectMaterials(article.id)
    const evidence = rows.find((row) => row.title === '素材')!
    expect(evidence).toBeTruthy()
    expect(evidence.use ?? '').toMatch(/事实只从这里取/)
    expect(evidence.text).toMatch(/E-01 空闲卸载的默认值/)
    expect(evidence.text).toMatch(/空闲 120 秒后进程被 SIGTERM/)
    expect(evidence.text).toMatch(/E-02 权重加载耗时/)
    expect(evidence.text.includes('支撑的关键事实')).toBe(false)
    expect(evidence.text.includes('出处')).toBe(false)
  } finally {
    article.cleanup()
  }
})

test('素材摘要读嵌套列表里的摘录内容', () => {
  const article = stageMaterials('_studio-llm-context-nested', {
    brief: BRIEF,
    evidence: '# 证据\n\n## E-23 转录\n\n- 摘录内容：\n  - 第一处对不上。\n  - 第二处对不上。\n',
  })
  try {
    const evidence = collectMaterials(article.id).find((row) => row.title === '素材')!
    expect(evidence.text).toBe('E-23 转录：第一处对不上。；第二处对不上。')
  } finally {
    article.cleanup()
  }
})

test('素材摘要也能读编号写法的摘录要点', () => {
  const article = stageMaterials('_studio-llm-context-points', {
    brief: BRIEF,
    evidence:
      '# 证据\n\n## E-01：通知记录\n\n- 摘录要点：\n  1. 通知记录保存标题与正文。\n  2. 站内可见范围由 RLS 决定。\n',
  })
  try {
    const rows = collectMaterials(article.id)
    const evidence = rows.find((row) => row.title === '素材')!
    expect(evidence.text).toMatch(/E-01 通知记录/)
    expect(evidence.text).toMatch(/通知记录保存标题与正文/)
    expect(evidence.text).toMatch(/站内可见范围由 RLS 决定/)
  } finally {
    article.cleanup()
  }
})

test('大纲送结构行与各节标题加证据编号', () => {
  const article = stageMaterials('_studio-llm-context-outline', {
    brief: BRIEF,
    evidence: EVIDENCE,
    outline: OUTLINE,
  })
  try {
    const rows = collectMaterials(article.id)
    const outline = rows.find((row) => row.title === '大纲')!
    expect(outline).toBeTruthy()
    expect(outline.use ?? '').toMatch(/这一栏沿用这个结构/)
    expect(outline.text).toMatch(/结构：先摆冷启动的体感/)
    expect(outline.text).toMatch(/第一节：冷启动的体感｜证据 E-01/)
    expect(outline.text).toMatch(/第二节：常驻的代价｜证据 E-02/)
    expect(outline.text.includes('触发场景')).toBe(false)
  } finally {
    article.cleanup()
  }
})

test('素材条目按预算截断，超预算的条目不送', () => {
  const entries = Array.from({ length: 8 }, (_, i) =>
    [
      `## E-0${i + 1} 第${i + 1}条证据`,
      '',
      '- 摘录内容：',
      `  1. 第${i + 1}条证据的要点，写满一段用来验证预算截断。${'字'.repeat(60)}`,
      '',
    ].join('\n'),
  ).join('\n')
  const article = stageMaterials('_studio-llm-context-budget', {
    brief: BRIEF,
    evidence: `# 证据\n\n${entries}`,
  })
  try {
    const rows = collectMaterials(article.id)
    const evidence = rows.find((row) => row.title === '素材')!
    expect(evidence.text).toMatch(/E-01/)
    expect(evidence.text.includes('E-08')).toBe(false)
    expect([...evidence.text].length).toBeLessThanOrEqual(760)
  } finally {
    article.cleanup()
  }
})

test('命题摘要带上读者问题', () => {
  const article = stageMaterials('_studio-llm-context-readers', {
    brief: `${BRIEF}\n## 读者问题\n\n1. 卸载以后再写，要等多久？\n2. 常驻要多占多少内存？\n`,
  })
  try {
    const brief = collectMaterials(article.id).find((row) => row.title === '命题')!
    expect(brief.text).toMatch(/读者问题：1\. 卸载以后再写，要等多久？/)
    expect(brief.text).toMatch(/常驻要多占多少内存/)
  } finally {
    article.cleanup()
  }
})

test('材料按命题、素材、大纲的顺序送，缺的文件跳过', () => {
  const article = stageMaterials('_studio-llm-context-order', { brief: BRIEF, outline: OUTLINE })
  try {
    expect(collectMaterials(article.id).map((row) => row.title)).toEqual(['命题', '大纲'])
  } finally {
    article.cleanup()
  }
})
