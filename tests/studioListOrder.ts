import assert from 'node:assert/strict'

export type StudioListRow = { id: string; stage: string }

export function assertStudioListOrder(list: readonly StudioListRow[]) {
  const ids = list.map((row) => row.id)
  const firstPublished = list.findIndex((row) => row.stage === 'published')
  const activeEnd = firstPublished >= 0 ? firstPublished : list.length
  if (firstPublished >= 0) {
    assert.ok(list.slice(0, firstPublished).every((row) => row.stage !== 'published'))
    assert.ok(list.slice(firstPublished).every((row) => row.stage === 'published'))
  }
  for (let i = 1; i < activeEnd; i++) {
    assert.ok(ids[i - 1].localeCompare(ids[i], 'en', { numeric: true }) > 0)
  }
  if (firstPublished >= 0) {
    for (let i = firstPublished + 1; i < list.length; i++) {
      assert.ok(list[i - 1].id.localeCompare(list[i].id, 'en', { numeric: true }) > 0)
    }
  }
}
