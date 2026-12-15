import { describe, expect, it } from 'vitest'
import type { Block } from '../../src/core/blocks.ts'
import { advanceBlockBaseline, advanceFieldBaseline, mergeBlocks, mergeFields } from '../../web/src/editor/manuscriptMerge.ts'

type Shot = { title: string; body: string; topics: string[] }
const base: Shot = { title: '原标题', body: '原正文', topics: ['一个'] }

describe('稿件字段三路合并', () => {
  it('本地没改的字段跟随远端，本地改了的不同字段保留', () => {
    const local = { ...base, body: '本地正文' }
    const remote = { ...base, title: 'MCP 新标题' }
    const result = mergeFields(base, local, remote, ['title', 'body', 'topics'])
    expect(result.conflicts).toEqual([])
    expect(result.value).toEqual({ title: 'MCP 新标题', body: '本地正文', topics: ['一个'] })
  })

  it('双方改同一字段且值不同，保留冲突而不选边', () => {
    const local = { ...base, title: '本地标题' }
    const remote = { ...base, title: '远端标题' }
    const result = mergeFields(base, local, remote, ['title', 'body', 'topics'])
    expect(result.conflicts).toEqual(['title'])
    expect(result.value.title).toBe('本地标题')
  })

  it('双方作出相同修改时不算冲突', () => {
    const local = { ...base, title: '相同标题' }
    const remote = { ...base, title: '相同标题' }
    expect(mergeFields(base, local, remote, ['title']).conflicts).toEqual([])
  })

  it('话题作为完整字段判断，不把双方增删自动拼成超集合', () => {
    const local = { ...base, topics: ['本地'] }
    const remote = { ...base, topics: ['远端'] }
    expect(mergeFields(base, local, remote, ['topics']).conflicts).toEqual(['topics'])
  })

  it('不同字段合并后，只推进远端字段，不把本地仍待保存的正文标成已保存', () => {
    const local = { ...base, body: '本地正文' }
    const remote = { ...base, title: 'MCP 新标题' }
    const adopted = advanceFieldBaseline(base, base, local, remote, ['title', 'body', 'topics'])
    expect(adopted.title).toBe('MCP 新标题')
    expect(adopted.body).toBe('原正文')
  })

  it('远端删除内容而本地未改时采用远端空值', () => {
    const remote = { ...base, body: '' }
    const result = mergeFields(base, base, remote, ['body'])
    expect(result.value.body).toBe('')
    expect(result.conflicts).toEqual([])
  })
})

const paragraph = (text: string): Block => ({ type: 'paragraph', text })

describe('正文块三路合并', () => {
  const before = [paragraph('第一段'), paragraph('第二段'), paragraph('第三段')]

  it('不同块的修改自动合并', () => {
    const local = [paragraph('第一段'), paragraph('本地第二段'), paragraph('第三段')]
    const remote = [paragraph('第一段'), paragraph('第二段'), paragraph('MCP 第三段')]
    const result = mergeBlocks(before, local, remote)
    expect(result.conflicts).toEqual([])
    expect(result.value.blocks.map((block) => block.type === 'paragraph' && block.text)).toEqual([
      '第一段',
      '本地第二段',
      'MCP 第三段',
    ])
  })

  it('同一块的双方修改不做字符级拼接', () => {
    const local = [paragraph('第一段'), paragraph('本地第二段'), paragraph('第三段')]
    const remote = [paragraph('第一段'), paragraph('MCP 第二段'), paragraph('第三段')]
    const result = mergeBlocks(before, local, remote)
    expect(result.conflicts).toEqual(['blocks.1'])
  })

  it('远端增删块时不按旧索引合并本地正文', () => {
    const local = [paragraph('第一段'), paragraph('本地第二段'), paragraph('第三段')]
    const remote = [paragraph('第一段'), paragraph('新增段'), paragraph('第二段'), paragraph('第三段')]
    const result = mergeBlocks(before, local, remote)
    expect(result.conflicts).toEqual(['blocks'])
  })

  it('本地移动块后即使数量不变也不自动套用远端索引', () => {
    const local = [paragraph('第二段'), paragraph('第一段'), paragraph('第三段')]
    const remote = [paragraph('第一段'), paragraph('第二段'), paragraph('远端第三段')]
    const result = mergeBlocks(before, local, remote, { localStructureChanged: true })
    expect(result.conflicts).toEqual(['blocks'])
  })

  it('本地未改结构时跟随远端增删，并把新块推进已保存基线', () => {
    const remote = [paragraph('第一段'), paragraph('新增段'), paragraph('第二段'), paragraph('第三段')]
    const merged = mergeBlocks(before, before, remote)
    expect(merged.conflicts).toEqual([])
    expect(advanceBlockBaseline(before, before, before, remote)).toBe(remote)
  })

  it('不同块合并后只推进远端块，本地修改块仍需保存', () => {
    const local = [paragraph('第一段'), paragraph('本地第二段'), paragraph('第三段')]
    const remote = [paragraph('第一段'), paragraph('第二段'), paragraph('MCP 第三段')]
    const adopted = advanceBlockBaseline(before, before, local, remote)
    expect(adopted[1]).toBe(before[1])
    expect(adopted[2]).toBe(remote[2])
  })
})
