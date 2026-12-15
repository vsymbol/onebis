export type WriteScheme = {
  id: string
  label: string
  group: string
  helpEmpty: string
  helpFilled: string
  empty: string
  filled: string
  defaultOn: boolean
  needsText: boolean
  /** 该方案的建议温度：保真类改写用低温度，需要补写的用稍高温度。 */
  temperature: number
  /** 一组改前改后，示范改法；小模型照着示例比照着描述更稳。 */
  example: string
}

export const WRITE_SCHEME_GROUPS = ['写清楚', '改长短', '改口气', '看位置'] as const

export const WRITE_SCHEMES: WriteScheme[] = [
  {
    id: 'clarify',
    label: '理清',
    group: '写清楚',
    helpEmpty: '按“谁、条件、动作、结果”整理材料，不增加事实',
    helpFilled: '把现有文字理成“谁、条件、动作、结果”，不增加事实',
    empty: '根据材料，写清谁在什么条件下做了什么、结果怎样。事实只取自材料。',
    filled: '把现有文字理成谁在什么条件下做了什么、结果怎样。事实和结论保持不变。',
    defaultOn: true,
    needsText: false,
    temperature: 0.2,
    example: '改前：通知成为记录。\n改后：服务端收到通知后，创建一条通知记录。',
  },
  {
    id: 'copyedit',
    label: '改语病',
    group: '写清楚',
    helpEmpty: '只改语病、标点和明显不通的句子。这一栏暂无文字，暂时不能选用。',
    helpFilled: '只改语病、标点和明显不通的句子，不改事实',
    empty: '改语病只改正已有文字里的语病、标点和明显不通的句子。这一栏暂无文字，现在不能选用。',
    filled: '只改语病、标点和明显不通的句子。事实、切入和论点保持不变。',
    defaultOn: false,
    needsText: true,
    temperature: 0.2,
    example: '改前：回复内容要按苹果要求加密，不能直接回明文。\n改后：回复内容要按苹果要求加密，不能直接返回明文。',
  },
  {
    id: 'explain',
    label: '补解释',
    group: '写清楚',
    helpEmpty: '根据材料写一句白话解释，说明这个术语或步骤是什么、起什么作用',
    helpFilled: '补一句解释，让没接触过的读者也能读懂；只用材料里已有的细节',
    empty: '根据材料写一句白话解释，说明这个术语或步骤是什么、起什么作用。细节只取自材料。',
    filled: '在现有文字里补一句白话解释，让没接触过这件事的读者也能读懂。细节只取自材料，原有的句子保持不变。',
    defaultOn: false,
    needsText: false,
    temperature: 0.4,
    example:
      '改前：服务端用会话密钥计算第二份签名。\n改后：服务端用会话密钥计算第二份签名。会话密钥是服务端在用户登录时取得的临时密钥，只在当次下单签名时使用。',
  },
  {
    id: 'shorten',
    label: '缩写',
    group: '改长短',
    helpEmpty: '用最短的完整句写，删掉空话和重复，不增加事实',
    helpFilled: '删掉空话和重复，保留完整意思，不改结论',
    empty: '用最短的完整句，写这一栏在稿件结构里应当写清的内容。事实只取自材料。',
    filled: '删掉空话和重复，一段只推进一件事。事实和结论保持不变。',
    defaultOn: false,
    needsText: false,
    temperature: 0.2,
    example: '改前：道具准备好了之后，接下来我们就可以正式进入到下单这个环节了。\n改后：道具准备好之后，进入下单环节。',
  },
  {
    id: 'plain',
    label: '更直白',
    group: '改口气',
    helpEmpty: '少用行话，按命题里的读者能看懂的方式起草',
    helpFilled: '把行话换成读者听得懂的说法，不改事实',
    empty: '按命题里的读者问题起草，用读者听得懂的说法',
    filled: '把只有同行才懂的说法换成读者听得懂的说法，术语的意思保持准确',
    defaultOn: false,
    needsText: false,
    temperature: 0.2,
    example: '改前：现网验签失败时直接回 0。\n改后：在正式环境里，签名校验没有通过时，服务端返回 0。',
  },
  {
    id: 'neighbors',
    label: '接前后',
    group: '看位置',
    helpEmpty: '结合前后文字，为这一栏补好衔接',
    helpFilled: '只补好这一栏与前后文字的衔接',
    empty: '看前后文字，写这一栏在两段之间需要完成的衔接',
    filled: '看前后文字，只改这一栏开头或结尾与前后接不上的地方；相邻栏位保持原样',
    defaultOn: false,
    needsText: false,
    temperature: 0.2,
    example: '改前：服务端收到通知后，先校验签名并解密。\n改后：付款成功后，流程进入发货环节。服务端收到通知后，先校验签名并解密。',
  },
]

export function writeScheme(id: string): WriteScheme | undefined {
  return WRITE_SCHEMES.find((row) => row.id === id)
}

export function defaultWriteSchemeIds(): string[] {
  return WRITE_SCHEMES.filter((row) => row.defaultOn).map((row) => row.id)
}

export function selectedWriteSchemes(ids: string[]): WriteScheme[] {
  const seen = new Set<string>()
  const rows: WriteScheme[] = []
  for (const id of ids) {
    if (seen.has(id)) continue
    const row = writeScheme(id)
    if (!row) continue
    seen.add(id)
    rows.push(row)
  }
  return rows
}

export function schemeRunnable(row: WriteScheme, currentText: string): boolean {
  return Boolean(currentText.trim()) || !row.needsText
}

export function runnableWriteSchemes(ids: string[], currentText: string): WriteScheme[] {
  return selectedWriteSchemes(ids).filter((row) => schemeRunnable(row, currentText))
}
