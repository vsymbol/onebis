import { readFileSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { test, expect } from 'vitest';
import { DIGEST_MAX } from '../../src/core/digestLimit.ts'
import { draftIssues } from '../../src/llm/review.ts'

const root = path.dirname(fileURLToPath(import.meta.url))

test('模型稿沿用出稿禁用词和密钥规则', () => {
  expect(draftIssues('段落', '这个方案能赋能目标。').some((row) => row.includes('赋能'))).toBeTruthy()
  expect(draftIssues('段落', 'sk-abc1234567890').some((row) => row.includes('密钥'))).toBeTruthy()
})

test('摘要超过上限要标出来，标题不按这个上限', () => {
  const long = '甲'.repeat(DIGEST_MAX + 1)
  expect(draftIssues('摘要', long).some((row) => row.includes(String(DIGEST_MAX)))).toBeTruthy()
  expect(draftIssues('标题', long).length).toBe(0)
  const review = readFileSync(path.join(root, '../../src/llm/review.ts'), 'utf8')
  expect(review).toMatch(/DIGEST_MAX/)
  expect(/\b120\b/.test(review)).toBe(false)
  const prompt = readFileSync(path.join(root, '../../src/llm/prompt.ts'), 'utf8')
  expect(prompt).toMatch(/DIGEST_MAX/)
  const save = readFileSync(path.join(root, '../../src/core/wechatArticle.ts'), 'utf8')
  expect(save).toMatch(/clipChars\(patch\.digest, DIGEST_MAX\)/)
  const page = readFileSync(path.join(root, '../../web/src/editor/WechatEditor.tsx'), 'utf8')
  expect(page).toMatch(/maxLength=\{DIGEST_MAX\}/)
})

test('干净的模型稿不标问题', () => {
  expect(draftIssues('判断', '先确认返回路径，再决定要不要挡住输入。')).toEqual([])
})
