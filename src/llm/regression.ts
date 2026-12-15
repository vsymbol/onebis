import { existsSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { ARTICLES_DIR } from '../paths.ts'
import { loadArticle } from '../core/article.ts'
import { draftIssues } from './review.ts'

/** 固定回归稿件：在现有稿件中取 01/03/09，每篇 4 个栏位、每个栏位一种改法。只读稿件内容。 */
export const REGRESSION_ARTICLES = ['01', '03', '09'] as const

export type RegressionCase = {
  articleId: string
  stage: string
  field: string
  scheme: string
  label: string
}

export function collectRegressionCases(): RegressionCase[] {
  const cases: RegressionCase[] = []
  const articleIds = REGRESSION_ARTICLES.filter((id) => existsSync(path.join(ARTICLES_DIR, id)))
  for (const articleId of articleIds) {
    for (const [field, scheme] of [
      ['标题', 'clarify'],
      ['摘要', 'shorten'],
      ['段落', 'explain'],
      ['段落', 'copyedit'],
    ] as const) {
      cases.push({
        articleId,
        stage: '正文',
        field,
        scheme,
        label: `${articleId} · ${field} · ${scheme}`,
      })
    }
  }
  return cases
}

export type RegressionRow = {
  label: string
  ok: boolean
  chars: number
  lintIssues: string[]
  promptTokens: number
  completionTokens: number
  ms: number
  error?: string
}

export type RegressionReport = {
  generatedAt: string
  rows: RegressionRow[]
}

/** 栏位当前文本只读 content.json。 */
export function currentFieldText(articleId: string, field: string): string {
  const doc = loadArticle(path.join(ARTICLES_DIR, articleId), articleId)
  if (!doc) return ''
  if (field === '标题') return doc.title
  if (field === '摘要') return doc.digest ?? ''
  const block = doc.blocks.find((row) => row.type === 'paragraph')
  return block && block.type === 'paragraph' ? block.text : ''
}

type SseDone = { done: true; usage: { promptTokens: number; completionTokens: number }; truncated: number[] }

async function generateOnce(
  fetchImpl: typeof fetch,
  base: string,
  body: Record<string, unknown>,
): Promise<{ text: string; usage: { promptTokens: number; completionTokens: number } }> {
  const res = await fetchImpl(`${base}/api/llm/generate`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: base },
    body: JSON.stringify(body),
  })
  if (!res.ok || !res.body) throw new Error(`生成请求失败：HTTP ${res.status}`)
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let text = ''
  let done: SseDone | null = null
  for (;;) {
    const { value, done: streamDone } = await reader.read()
    if (streamDone) break
    buffer += decoder.decode(value, { stream: true })
    for (;;) {
      const at = buffer.indexOf('\n\n')
      if (at < 0) break
      const frame = buffer.slice(0, at)
      buffer = buffer.slice(at + 2)
      for (const line of frame.split('\n')) {
        if (!line.startsWith('data: ')) continue
        const event = JSON.parse(line.slice(6)) as { delta?: string; index?: number; done?: true; usage?: SseDone['usage'] }
        if (typeof event.delta === 'string' && (event.index ?? 0) === 0) text += event.delta
        if (event.done && event.usage) done = { done: true, usage: event.usage, truncated: [] }
      }
    }
  }
  if (!done) throw new Error('生成流没有返回用量')
  return { text, usage: done.usage }
}

/** 跑一遍全部用例并输出报告；模型走正在运行的 Onebis 服务（npm run studio）。 */
export async function runRegression(
  cases: RegressionCase[],
  fetchImpl: typeof fetch = fetch,
  base = 'http://127.0.0.1:8800',
): Promise<RegressionReport> {
  const rows: RegressionRow[] = []
  for (const testCase of cases) {
    const row: RegressionRow = {
      label: testCase.label,
      ok: false,
      chars: 0,
      lintIssues: [],
      promptTokens: 0,
      completionTokens: 0,
      ms: 0,
    }
    rows.push(row)
    const started = Date.now()
    try {
      const { text, usage } = await generateOnce(fetchImpl, base, {
        articleId: testCase.articleId,
        stage: testCase.stage,
        field: testCase.field,
        currentText: currentFieldText(testCase.articleId, testCase.field),
        instruction: '',
        schemes: [testCase.scheme],
      })
      row.ms = Date.now() - started
      row.chars = text.trim().length
      row.lintIssues = draftIssues(testCase.field, text)
      row.promptTokens = usage.promptTokens
      row.completionTokens = usage.completionTokens
      row.ok = text.trim().length > 0 && row.lintIssues.length === 0
    } catch (err) {
      row.ms = Date.now() - started
      row.error = err instanceof Error ? err.message : String(err)
    }
  }
  return { generatedAt: new Date().toISOString(), rows }
}

const here = path.dirname(fileURLToPath(import.meta.url))

export async function main(): Promise<void> {
  const base = process.env.STUDIO_REGRESSION_BASE ?? 'http://127.0.0.1:8800'
  const report = await runRegression(collectRegressionCases(), fetch, base)
  const out = path.join(here, '..', '..', 'llm-regression.json')
  writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`)
  const bad = report.rows.filter((row) => !row.ok)
  console.log(`完成 ${report.rows.length} 例，其中 ${bad.length} 例未通过；报告已写入 ${out}`)
  for (const row of bad) {
    console.log(`✘ ${row.label}${row.error ? `：${row.error}` : `：${row.lintIssues.join('；') || '空输出'}`}`)
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  await main()
}
