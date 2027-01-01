import { describe, expect, test } from 'vitest'
import { PLATFORM_CONTENT, composePublishText, coverHint, coverRatio, formatTopicList, platformContent, publicTitle } from '../../src/core/platformContent.ts'
import { publishContent } from '../../src/core/publishSpec.ts'
import { blankOutbox } from '../../src/core/saveOutbox.ts'
import { outboxDirectory, parseOutbox } from '../../src/core/outbox.ts'
import { getAdapter } from '../../src/channels/registry.ts'

const lines = Object.keys(PLATFORM_CONTENT)

describe('平台发布内容清单', () => {
  test('十六个平台都声明形态、标题角色和可用场景', () => {
    expect(lines).toHaveLength(16)
    for (const line of lines) {
      const profile = PLATFORM_CONTENT[line as keyof typeof PLATFORM_CONTENT]
      expect(profile.fields.length).toBeGreaterThan(0)
      expect(profile.required.length).toBeGreaterThan(0)
      expect(publishContent(line)).toEqual(profile.required)
      expect(profile.previewScenes.length).toBeGreaterThan(0)
      expect(['public', 'question', 'internal']).toContain(profile.titleRole)
    }
  })

  test('封面比例与规格提示由同一份声明派生，未声明的平台用默认比例且不显示提示', () => {
    expect(platformContent('sspai')?.cover).toEqual({ ratio: '4 / 3', pixels: '1600×1200' })
    expect(coverRatio('sspai')).toBe('4 / 3')
    expect(coverHint('sspai')).toBe('4:3\n1600×1200')
    expect(coverRatio('juejin')).toBe('16 / 9')
    expect(coverHint('juejin')).toBe('16:9\n1303×734')
    expect(coverRatio('wechat')).toBe('2.35 / 1')
    expect(coverHint('wechat')).toBe('2.35:1\n900×383')
    expect(coverRatio('zhihu')).toBe('16 / 9')
    expect(coverHint('zhihu')).toBeUndefined()
  })

  test('动态的管理名称不进入发布文本，知乎问题保留', () => {
    for (const line of ['x', 'weibo', 'threads', 'bluesky', 'mastodon', 'jike']) {
      expect(publicTitle(line, '内部选题名')).toBe('')
      expect(composePublishText({ channel: line, title: '内部选题名', body: '实际帖文' })).toBe('实际帖文')
    }
    expect(publicTitle('zhihu', '对方不回消息怎么办')).toBe('对方不回消息怎么办')
  })

  test('六个动态平台都不设置统一的虚构字数上限', () => {
    for (const line of ['x', 'weibo', 'threads', 'bluesky', 'mastodon', 'jike']) {
      expect(getAdapter(line)?.limits, line).toEqual({})
    }
  })

  test('新元数据经过空白稿、保存文件和重新解析不丢失', () => {
    const file = `${outboxDirectory('juejin')}/metadata-test/content.json`
    const item = parseOutbox(JSON.stringify({
      ...blankOutbox('juejin', 'metadata-test', '测试稿'),
      category: '前端',
      tags: ['React', '编辑'],
      summary: '摘要正文',
      coverFile: 'cover.png',
    }), file, 'juejin')
    expect(item.category).toBe('前端')
    expect(item.tags).toEqual(['React', '编辑'])
    expect(item.summary).toBe('摘要正文')
    expect(item.coverFile).toBe('cover.png')
  })

  test('逐平台只拼接声明的公开字段，并保留各平台文本顺序', () => {
    const meta = {
      node: '分享创造',
      category: '前端',
      tags: ['React', '效率'],
      summary: '一句简介',
      declaration: 'direct-interest',
      websiteUrl: 'https://example.com/app',
      price: '免费',
      location: '杭州',
    }
    const input = {
      title: '公开标题',
      body: '正文内容',
      topics: ['独立开发'],
      meta,
      formatTopics: formatTopicList,
      formatDeclaration: () => '存在直接利益关系',
    }
    const expected: Record<string, string> = {
      xiaohongshu: '公开标题\n\n正文内容\n\n#独立开发',
      'wechat-pic': '公开标题\n\n正文内容',
      x: '正文内容',
      weibo: '正文内容',
      threads: '正文内容',
      bluesky: '正文内容',
      mastodon: '正文内容',
      jike: '正文内容',
      zhihu: '公开标题\n\n正文内容',
      v2ex: '公开标题\n\n正文内容\n\n节点：分享创造',
      juejin: '公开标题\n\n正文内容\n\n分类：前端\n\n#React #效率\n\n一句简介',
      sspai: '公开标题\n\n正文内容\n\n#React #效率\n\n存在直接利益关系\n\n一句简介',
      appinn: '公开标题\n\n正文内容\n\n分类：前端\n\n#React #效率\n\nhttps://example.com/app\n\n免费\n\n一句简介',
      douyin: '公开标题\n\n正文内容\n\n#独立开发\n\n杭州',
      'wechat-channels': '公开标题\n\n正文内容\n\n#独立开发\n\n杭州',
    }
    for (const [line, text] of Object.entries(expected)) {
      expect(composePublishText({ channel: line, ...input }), line).toBe(text)
    }
    expect(composePublishText({ channel: 'wechat', ...input })).toBe('公开标题\n\n正文内容')
  })

  test('视频导出文本使用标题、发布说明、话题和位置，不读取口播', async () => {
    const adapter = getAdapter('douyin')
    expect(adapter).toBeTruthy()
    expect(adapter?.fieldSpecs.some((field) => field.name === 'script')).toBe(false)
    expect(adapter?.requirements.export).toContain('video')
  })
})
