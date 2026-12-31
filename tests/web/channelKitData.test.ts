import { expect, test } from 'vitest'
import type { PlatformKitDocument } from '../../src/core/platformKit.ts'
import { platformKitSections } from '../../web/src/lib/channelKitData.ts'

const emptyDoc = {
  positioning: { text: '' },
  templates: [],
  rules: { text: '' },
} satisfies PlatformKitDocument

test('没有内容时三项仍在，只有模板计数量', () => {
  const sections = platformKitSections(emptyDoc)
  expect(sections.map((row) => row.kind)).toEqual(['positioning', 'rules', 'templates'])
  expect(sections.every((row) => row.count == null)).toBe(true)

  const rules = platformKitSections({
    ...emptyDoc,
    rules: { text: '## 发布规格\n\n正文\n\n## 来源\n\n- 链接' },
  })
  expect(rules.find((row) => row.kind === 'rules')?.exhibit).toEqual({
    kind: 'rules',
    text: '## 发布规格\n\n正文\n\n## 来源\n\n- 链接',
  })
})
