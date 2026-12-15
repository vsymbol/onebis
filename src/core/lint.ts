import type { ArticleContent } from './article.ts'
import type { CheckIssue, CheckResult } from './result.ts'

const RULES: { code: string; message: string; re: RegExp }[] = [
  { code: 'wechat-contact', message: '正文包含个人微信或加微信话术，请删除相关内容', re: /加我微信|微信号|wxid_/ },
  { code: 'download-cta', message: '正文包含立即下载、限时下载或应用商店下载号召，请删除相关表述', re: /立即下载|马上下载|点击下载|限时下载|应用商店下载/ },
  { code: 'secret-shape', message: '正文疑似包含密钥或私钥，请删除后再保存', re: /sk-[A-Za-z0-9]{10,}|BEGIN PRIVATE KEY|service_role/ },
  { code: 'qr-lead', message: '正文包含二维码领取引导，请删除相关表述', re: /二维码领取|扫二维码领取|扫码领取/ },
  { code: 'prompt-dump', message: '正文包含提示词全文或内部口令，请删除相关内容', re: /【系统】|系统提示词全文|以下是系统提示词/ },
  { code: 'missing-material', message: '正文仍有【缺材料】标记，请补上事实或删除这句话', re: /【缺材料/ },
]

/**
 * 通用质量禁用词规则：错别字、职场黑话与直译词，随引擎带走。
 * 品牌档位类规则（旧称、会员档位、品牌指称）由内容包的 词表.json 提供，运行时合并。
 */
const BANNED_TERMS_RULES: { code: string; message: string; re: RegExp }[] = [
  { code: 'banned-jargon-align', message: '不用“对齐价值”；改把价值说清楚', re: /对齐价值/ },
  { code: 'banned-jargon-consensus', message: '不用“求共识”；改谈拢', re: /求共识/ },
  { code: 'banned-jargon-hard-fight', message: '不用“硬刚”；改强硬顶回去', re: /硬刚/ },
  { code: 'banned-translation-support', message: '不用“联系支持”；改联系客服', re: /联系支持/ },
  { code: 'banned-english-magically', message: '中文文案不夹英文 magically；改凭空', re: /magically/ },
  { code: 'banned-typo-account', message: '不用“帐户 / 帐号 / 登陆”错别字；改账号 / 登录', re: /帐户|帐号|登陆/ },
  { code: 'banned-jargon-funeng', message: '不用职场黑话“赋能”；改帮…达成目标', re: /赋能/ },
  { code: 'banned-jargon-zhuashou', message: '不用职场黑话“抓手”；改方法 / 着力点', re: /抓手/ },
  { code: 'banned-jargon-kelidu', message: '不用职场黑话“颗粒度”；改精细程度 / 拆分方式', re: /颗粒度/ },
  { code: 'banned-translation-coldface', message: '不用直译词“冷面幽默”（deadpan）；改不动声色的幽默', re: /冷面幽默/ },
  { code: 'banned-translation-golden', message: '不用直译词“黄金样本”（golden examples）；改范文', re: /黄金样本/ },
  {
    code: 'banned-translation-attach',
    message: '提示词组装不用“挂 / 剔 / 易变块 / 守站位”；改注入 / 去掉 / 常变内容 / 按场合说话',
    re: /总会挂|有内容才挂|有条目才挂|剔与本题|易变块|守站位/,
  },
]

export type WordlistRule = { code: string; message: string; re: RegExp }

let wordlistRules: WordlistRule[] = []

/**
 * 品牌档位禁用词规则由服务端在启动时向引擎注册（loadStandardRules），
 * 引擎本身只带通用质量规则，内容包词表已从运行时移除。
 */
export function registerWordlistRules(rules: WordlistRule[]): void {
  const codes = new Set(BANNED_TERMS_RULES.map((rule) => rule.code))
  for (const rule of rules) {
    if (codes.has(rule.code)) throw new Error(`词表规则 code 与引擎规则重复：${rule.code}`)
    codes.add(rule.code)
  }
  wordlistRules = rules
}

/** 通用规则 + 内容包词表规则的合并结果。 */
function mergedBannedTermRules(): WordlistRule[] {
  return [...BANNED_TERMS_RULES, ...wordlistRules]
}

export function lintBannedTerms(text: string): CheckResult {
  const issues: CheckIssue[] = []
  for (const rule of mergedBannedTermRules()) {
    if (rule.re.test(text)) issues.push({ code: rule.code, message: rule.message, re: rule.re.source })
  }
  return { ok: issues.length === 0, issues }
}

export function lintPattern(code: string): RegExp | undefined {
  return RULES.find((rule) => rule.code === code)?.re ?? mergedBannedTermRules().find((rule) => rule.code === code)?.re
}

export function lintArticle(text: string): CheckResult {
  const issues: CheckIssue[] = []
  for (const rule of RULES) {
    if (rule.re.test(text)) issues.push({ code: rule.code, message: rule.message })
  }
  return { ok: issues.length === 0, issues }
}

/**
 * 结构检查：删块留下的空壳（text/name 全空）不算内容，抓出来让作者删干净。
 */
function isEmptyBlock(block: ArticleContent['blocks'][number]): boolean {
  const blank = (text: string) => text.trim() === ''
  switch (block.type) {
    case 'section':
      return blank(block.no) && blank(block.title)
    case 'term':
      return blank(block.name) && blank(block.text)
    case 'heading':
    case 'quote':
    case 'code':
      return blank(block.text)
    case 'paragraph':
      return blank(block.text) && (block.theme !== '黄砖' || blank(block.cost ?? ''))
    case 'compare':
      return block.rows.every((row) => blank(row.left) && blank(row.right))
    case 'steps':
      return block.items.every(blank)
    case 'figure':
      return blank(block.file) && blank(block.title) && blank(block.script) && blank(block.caption)
    case 'divider':
      return false
  }
}

export function lintArticleStructure(article: ArticleContent): CheckResult {
  const issues: CheckIssue[] = []
  if (article.blocks.length === 0) {
    issues.push({ code: 'empty-article', message: '正文还没有内容，请先写下正文' })
  }
  article.blocks.forEach((b, i) => {
    if (isEmptyBlock(b)) {
      issues.push({ code: 'empty-block', message: `内容块 blocks[${i}] 为空（${b.type}），请删除或补充内容` })
    }
  })
  return { ok: issues.length === 0, issues }
}
