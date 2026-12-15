export type DecisionCompare = {
  title: string
  max: number
  dimensions: string[]
  brief: string
  // 为 true 时只在作者明确要几个版本（界面侧：勾选了至少两种写作方式）时才出现。
  authorTriggered: boolean
}

const STYLE_FIELDS = new Set(['标题', '摘要', '场景', '判断'])

const STYLE: DecisionCompare = {
  title: '表达比较',
  max: 2,
  dimensions: ['表达切入', '语句节奏', '用词分寸'],
  brief: '保持事实、结论、结构和块类型不变，只在表达切入、语句节奏、用词分寸上形成可比较的差异。',
  authorTriggered: true,
}

/** 标题、摘要、场景和判断在作者同时选了多种写法时才比较。比较看栏位，不看稿件阶段。 */
export function decisionCompare(field: string): DecisionCompare | undefined {
  if (STYLE_FIELDS.has(field)) return STYLE
  return undefined
}
