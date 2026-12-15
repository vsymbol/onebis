import { rmSync } from 'node:fs'
import { afterEach, describe, expect, test } from 'vitest'
import { createItem, getItem, saveItem } from '../../src/channels/service.ts'
import { itemDir } from '../../src/core/itemStore.ts'

const createdIds: { channel: string; id: string }[] = []

afterEach(() => {
  for (const item of createdIds.splice(0)) rmSync(itemDir(item.channel, item.id), { recursive: true, force: true })
})

describe('平台发布元数据', () => {
  test('掘金分类、标签、摘要和题图通过修订保存并可重新读取', async () => {
    const created = await createItem('juejin', '元数据测试', {
      title: '元数据测试',
      blocks: [{ type: 'paragraph', text: '正文' }],
      category: '前端',
      tags: ['React'],
      summary: '第一版摘要',
      coverFile: 'cover.png',
    })
    expect(created.ok).toBe(true)
    if (!created.ok) return
    createdIds.push({ channel: 'juejin', id: created.data.id })

    const saved = await saveItem('juejin', created.data.id, {
      category: '开发工具',
      tags: ['React', '编辑'],
      summary: '发布摘要',
    }, created.data.revision)
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    expect(saved.data.content).toMatchObject({
      category: '开发工具',
      tags: ['React', '编辑'],
      summary: '发布摘要',
      coverFile: 'cover.png',
    })

    const reread = getItem('juejin', created.data.id)
    expect(reread.ok).toBe(true)
    if (reread.ok) {
      expect(reread.data.content).toMatchObject({ category: '开发工具', tags: ['React', '编辑'], summary: '发布摘要' })
    }
  })

  test('公众号原文链接随文章补丁保存，其他平台不接受这个字段', async () => {
    const created = await createItem('wechat', '原文链接测试', { title: '标题', blocks: [{ type: 'paragraph', text: '正文' }] })
    expect(created.ok).toBe(true)
    if (!created.ok) return
    createdIds.push({ channel: 'wechat', id: created.data.id })
    const saved = await saveItem('wechat', created.data.id, { sourceUrl: 'https://example.com/original' }, created.data.revision)
    expect(saved.ok).toBe(true)
    if (saved.ok) expect(saved.data.content.sourceUrl).toBe('https://example.com/original')
    const juejin = await createItem('juejin', '链接字段测试', { title: '标题', blocks: [{ type: 'paragraph', text: '正文' }] })
    expect(juejin.ok).toBe(true)
    if (!juejin.ok) return
    createdIds.push({ channel: 'juejin', id: juejin.data.id })
    const rejected = await saveItem('juejin', juejin.data.id, { sourceUrl: 'https://example.com' }, juejin.data.revision)
    expect(rejected.ok).toBe(false)
  })

  test('V2EX 保存节点，知乎把标题作为问题，X 拒绝不存在的节点字段', async () => {
    const v2ex = await createItem('v2ex', '节点测试', {
      title: '主题标题',
      blocks: [{ type: 'paragraph', text: '正文' }],
      node: '分享创造',
    })
    expect(v2ex.ok).toBe(true)
    if (v2ex.ok) createdIds.push({ channel: 'v2ex', id: v2ex.data.id })
    expect(v2ex.ok && v2ex.data.content.node).toBe('分享创造')

    const zhihu = await createItem('zhihu', '内部列表名', {
      title: '对方不回消息怎么办',
      blocks: [{ type: 'paragraph', text: '回答' }],
    })
    expect(zhihu.ok).toBe(true)
    if (zhihu.ok) {
      createdIds.push({ channel: 'zhihu', id: zhihu.data.id })
      expect(zhihu.data.content.title).toBe('对方不回消息怎么办')
    }

    const x = await createItem('x', '内部管理名', { body: '实际帖文' })
    expect(x.ok).toBe(true)
    if (x.ok) {
      createdIds.push({ channel: 'x', id: x.data.id })
      const rejected = await saveItem('x', x.data.id, { node: '不存在的字段' }, x.data.revision)
      expect(rejected.ok).toBe(false)
    }
  })
})
