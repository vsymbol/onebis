import { expect, test } from 'vitest'
import type { PlatformKitDocument } from '../../src/core/platformKit.ts'
import { platformKitSections } from '../../web/src/lib/channelKitData.ts'

const emptyDoc = {
  positioning: { base: null, aims: [], layers: [], text: '' },
  templates: [],
  standards: [],
  standardSkills: [],
} satisfies PlatformKitDocument

test('没有文件时三项仍在，有内容才计数量', () => {
  const sections = platformKitSections(emptyDoc)
  expect(sections.map((row) => row.kind)).toEqual(['positioning', 'templates', 'standards'])
  expect(sections.every((row) => row.count == null)).toBe(true)

  const standards = platformKitSections({
    ...emptyDoc,
    standards: [{ name: '成稿标准.md', text: '## 标题\n\n## 摘要\n\n## 封面\n\n## 正文\n' }],
  })
  expect(standards.find((row) => row.kind === 'standards')?.count).toBe(4)
  const bare = platformKitSections({
    ...emptyDoc,
    standards: [{ name: '成稿标准.md', text: '没有标题的正文' }],
  })
  expect(bare.find((row) => row.kind === 'standards')?.count).toBe(1)
})
