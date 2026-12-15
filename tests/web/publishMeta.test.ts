import { describe, expect, test } from 'vitest'
import { changedMeta, composeWebPublishText, metaOf, sameMeta, withMetaPatch } from '../../web/src/lib/publishMeta.ts'

const meta = metaOf({
  node: '分享创造',
  category: '前端',
  tags: ['React'],
  summary: '摘要',
  declaration: 'direct-interest',
  websiteUrl: 'https://example.com',
  price: '免费',
})

describe('网页发布元数据', () => {
  test('只提交变化字段，函数式更新和撤销比较保留完整列表', () => {
    const next = withMetaPatch(meta, { tags: ['Vue'], summary: '新摘要' })
    expect(changedMeta(meta, next)).toEqual({ tags: ['Vue'], summary: '新摘要' })
    expect(sameMeta(meta, next)).toBe(false)
    expect(sameMeta(next, withMetaPatch(next, { tags: ['Vue'] }))).toBe(true)
    expect(meta.tags).toEqual(['React'])
  })

  test('复制文本复用平台过滤，并使用当前语言的利益声明', () => {
    expect(composeWebPublishText({
      line: 'sspai',
      title: '少数派标题',
      body: '正文',
      meta,
      declaration: '存在直接利益关系',
    })).toBe('少数派标题\n\n正文\n\n#React\n\n存在直接利益关系\n\n摘要')
    expect(composeWebPublishText({
      line: 'v2ex',
      title: 'V2EX 标题',
      body: '正文',
      meta,
      declaration: '不应出现',
    })).toBe('V2EX 标题\n\n正文\n\n节点：分享创造')
    expect(composeWebPublishText({
      line: 'x',
      title: '内部名称',
      body: '实际帖文',
      meta,
      topics: ['不应出现'],
    })).toBe('实际帖文')
  })

  test('即刻复制按片段顺序保留文字和话题，不重复拼接独立话题', () => {
    expect(composeWebPublishText({
      line: 'jike',
      title: '内部名称',
      body: '',
      segments: [
        { type: 'text', text: '第一段' },
        { type: 'topic', topic: '独立开发' },
        { type: 'image', file: '01.png' },
        { type: 'text', text: '第二段' },
      ],
      topics: ['独立开发'],
      meta,
    })).toBe('第一段\n\n#独立开发\n\n第二段')
  })

  test('编辑页复制会带上声明平台的话题', () => {
    expect(composeWebPublishText({
      line: 'xiaohongshu',
      title: '标题',
      body: '正文',
      topics: ['露营', '装备'],
      meta,
    })).toBe('标题\n\n正文\n\n#露营 #装备')
  })
})
