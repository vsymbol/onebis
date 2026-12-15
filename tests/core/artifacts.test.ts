import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import { test, expect } from 'vitest'
import { ARTIFACT_MAX_BYTES, readArtifact, writeArtifact } from '../../src/core/artifacts.ts'
import { contentRevision, writeItemMeta } from '../../src/core/itemStore.ts'
import { CONTENT_ROOT } from '../../src/paths.ts'

function item(id: string): { id: string; cleanup: () => void } {
  const dir = mkdtempSync(path.join(CONTENT_ROOT, 'x', 'items', `${id}-`))
  const name = path.basename(dir)
  const content = path.join(dir, 'content.json')
  mkdirSync(dir, { recursive: true })
  writeFileSync(content, '{"id":"x","title":"工件","body":"正文"}\n')
  writeItemMeta('x', name, {
    title: '工件',
    contentKind: 'text',
    contentType: 'post',
    stage: 'draft',
    publishedRevision: null,
    publishedAt: null,
    ship: {},
  }, content)
  return { id: name, cleanup: () => rmSync(dir, { recursive: true, force: true }) }
}

test('工件可写可读，拒绝越界、超限和坏 JSON', () => {
  const fixture = item('_artifact')
  try {
    const saved = writeArtifact({ channel: 'x', id: fixture.id, kind: 'note', name: 'brief.md', format: 'md', content: '# 题目\n' })
    expect(readArtifact('x', fixture.id, 'note', 'brief.md')?.content).toBe(saved.content)
    expect(() => writeArtifact({ channel: 'x', id: fixture.id, kind: 'note', name: '../secret.md', format: 'md', content: 'x' })).toThrow(/文件名无效/)
    expect(() => writeArtifact({
      channel: 'x',
      id: fixture.id,
      kind: 'review',
      name: 'review.json',
      format: 'json',
      content: '{',
    })).toThrow(/JSON/)
    expect(() => writeArtifact({
      channel: 'x',
      id: fixture.id,
      kind: 'note',
      name: 'big.md',
      format: 'md',
      content: 'a'.repeat(ARTIFACT_MAX_BYTES + 1),
    })).toThrow(/256 KB/)
    expect(contentRevision(path.join(CONTENT_ROOT, 'x', 'items', fixture.id, 'content.json'))).toMatch(/^[a-f0-9]{16}$/)
  } finally {
    fixture.cleanup()
  }
})
