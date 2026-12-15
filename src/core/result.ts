/** re 为规则的匹配来源（正则 source），客户端用它把问题锚回正文位置，无需加载词表。 */
export type CheckIssue = { code: string; message: string; re?: string }
export type CheckResult = { ok: boolean; issues: CheckIssue[] }
