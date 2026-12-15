import { test, expect } from 'vitest'
import { parseArticle } from '../src/core/article.ts'
import { renderBlocks, type Block } from '../src/core/blocks.ts'
import { FIXTURE_ARTICLE_JSON } from '../src/core/fixtureArticle.ts'

test('夹具标明不作参考且含全部块型', () => {
  const a = parseArticle(FIXTURE_ARTICLE_JSON, 'fixture')
  expect(a.id).toBe('fixture')
  expect(a.reference).toBe(false)
  const types = new Set(a.blocks.map((b) => b.type))
  const expectedTypes: Block['type'][] = [
    'section',
    'term',
    'heading',
    'paragraph',
    'compare',
    'steps',
    'quote',
    'code',
    'figure',
    'divider',
  ]
  for (const t of expectedTypes) {
    expect(types.has(t), t).toBeTruthy()
  }
  expect(renderBlocks(a.blocks)).toMatch(/style=/)
})
