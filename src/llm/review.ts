import { lintArticle, lintBannedTerms } from '../core/lint.ts'
import { DIGEST_MAX } from '../core/digestLimit.ts'

export function draftIssues(field: string, text: string): string[] {
  const issues = [...lintArticle(text).issues, ...lintBannedTerms(text).issues]
  if (field === '摘要' && [...text].length > DIGEST_MAX) {
    issues.push({ code: 'digest-length', message: `摘要不超过 ${DIGEST_MAX} 字。` })
  }
  return issues.map((row) => row.message)
}

/** 剥掉模型偶尔包在正文外的围栏和应答前言，只留栏位正文。 */
export function cleanDraft(raw: string): string {
  let text = raw.replace(/\r\n/g, '\n').trim()
  const fence = text.match(/^```[a-z]*\n([\s\S]*?)\n?```$/i)
  if (fence) text = fence[1].trim()
  const lines = text.split('\n')
  const first = lines[0] ?? ''
  const isPreamble =
    lines.length > 1 &&
    [...first].length <= 30 &&
    /[：:]$/.test(first) &&
    /^(好的|明白了|以下是|这是|如下|根据|按要求|改写后|修改后)/.test(first)
  if (isPreamble) lines.shift()
  return lines.join('\n').trim()
}
