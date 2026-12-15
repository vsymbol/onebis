import type { SourceMaterial } from './context.ts'
import { DIGEST_MAX } from '../core/digestLimit.ts'
import type { WriteScheme } from './schemes.ts'

export type ChatMessage = { role: 'system' | 'user'; content: string }

export type FieldNeighbors = { before?: string; after?: string }

export type FieldPrompt = {
  writer: string
  stage: string
  field: string
  currentText: string
  instruction?: string
  neighbors?: FieldNeighbors
  materials: SourceMaterial[]
  scheme: WriteScheme
}

const FIELD_DUTY: Record<string, string> = {
  标题: '这一栏是标题：写清对象和本文的判断，判断由正文兑现。',
  摘要: `这一栏是摘要，不超过 ${DIGEST_MAX} 字：写清这篇解决什么问题、按什么顺序讲。`,
  场景: '这一栏是开篇：让读者认出自己的处境，并知道读完能解决什么。',
  判断: '这一栏用一句话写出工程判断，写清条件和结果。',
  代价: '这一栏写这个判断要付出的现实代价。',
  章节: '这一栏是序号后的节题：直接写出这一节讲的事物或动作。',
  名词: '这一栏是一个术语的通行叫法。',
  释义: '这一栏用一句白话解释这个术语是什么、起什么作用。',
  对照项: '这一栏写出要对照的那一项，用一个名称或一句短话。',
  说明: '这一栏说明这一项是什么、和另一侧差在哪里。',
  段落: '这一栏是一段正文：回答一个读者问题，或推进上一段留下的问题，并落到具体的例子、参数或现象上。',
  步骤: '这一栏是可以照着做的一步：写清谁做什么、结果怎样。',
  引用: '这一栏是可核对的原话或规约。',
  小标题: '这一栏是小标题：直接写出这一段讲的事物或动作。',
}

function fieldDuty(field: string): string {
  return FIELD_DUTY[field] ?? '只写这一栏要完成的那件事。'
}

function wrapSource(row: SourceMaterial): string {
  const use = row.use?.trim()
  const attrs = use ? `name="${row.title}" use="${use}"` : `name="${row.title}"`
  return `<source ${attrs}>\n${row.text.trim()}\n</source>`
}

function closingLine(instruction: string, current: string): string {
  const by = instruction ? '请按作者要求和本次改法' : '请按栏位职责和本次改法'
  const how = current
    ? `现有文字是底稿。${by}修改这一栏。`
    : instruction
      ? `这一栏暂无文字。${by}写。`
      : `这一栏暂无文字。${by}起草。`
  return `${how}只输出这一栏改好的正文；source、before、after 保持原样。`
}

export function trialMessages(writer: string, prompt: string): ChatMessage[] {
  return [
    { role: 'system', content: writer },
    { role: 'user', content: prompt },
  ]
}

export function fieldMessages(input: FieldPrompt): ChatMessage[] {
  const current = input.currentText.trim()
  const instruction = input.instruction?.trim() ?? ''
  const parts: string[] = []
  for (const row of input.materials.filter((item) => item.text.trim())) {
    parts.push(wrapSource(row))
  }
  const before = input.neighbors?.before?.trim() ?? ''
  const after = input.neighbors?.after?.trim() ?? ''
  if (before) parts.push(`<before>\n${before}\n</before>`)
  if (after) parts.push(`<after>\n${after}\n</after>`)
  const currentLines = [`栏位职责：${fieldDuty(input.field)}`]
  if (current) currentLines.push(current)
  parts.push(
    `<current field="${input.field}" stage="${input.stage}" empty="${current ? 'false' : 'true'}">\n${currentLines.join('\n')}\n</current>`,
  )
  if (instruction) parts.push(`<request>\n${instruction}\n</request>`)
  const duty = current ? input.scheme.filled : input.scheme.empty
  parts.push(`<scheme name="${input.scheme.label}">\n${duty}\n示例：\n${input.scheme.example}\n</scheme>`)
  parts.push(closingLine(instruction, current))
  return [
    { role: 'system', content: input.writer },
    { role: 'user', content: parts.join('\n\n') },
  ]
}
