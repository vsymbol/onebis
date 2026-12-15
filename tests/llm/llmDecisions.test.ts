import { test, expect } from 'vitest';
import { decisionCompare } from '../../src/llm/decisions.ts'

test('标题、摘要、场景和判断进入表达比较，事实必须不变', () => {
  for (const field of ['标题', '摘要', '场景', '判断']) {
    const decision = decisionCompare(field)!
    expect(decision, field).toBeTruthy()
    expect(decision.max).toBe(2)
    expect(decision.brief).toMatch(/保持事实、结论、结构和块类型不变/)
    expect(decision.authorTriggered).toBe(true)
  }
})

test('其他栏不进入比较，保持原有写稿界面', () => {
  expect(decisionCompare('段落')).toBe(undefined)
  expect(decisionCompare('收束')).toBe(undefined)
  expect(decisionCompare('命题')).toBe(undefined)
  expect(decisionCompare('大纲')).toBe(undefined)
})
