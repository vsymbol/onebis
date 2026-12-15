import { articleText, type ArticleContent } from './article.ts'
import { lintArticle, lintArticleStructure, lintBannedTerms } from './lint.ts'
import type { CheckIssue, CheckResult } from './result.ts'
import { skillsForStandard } from './skills.ts'

export function checkArticle(article: ArticleContent): CheckResult {
  if (skillsForStandard('wechat').length === 0) return { ok: true, issues: [] }
  const text = articleText(article)
  const issues: CheckIssue[] = [
    ...lintArticle(text).issues,
    ...lintArticleStructure(article).issues,
    ...lintBannedTerms(text).issues,
  ]
  return { ok: issues.length === 0, issues }
}
