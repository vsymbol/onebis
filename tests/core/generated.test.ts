import { readFileSync } from 'node:fs'
import { test, expect } from 'vitest'
import { readItemMeta } from '../../src/core/itemStore.ts'
import { saveWechatArticle } from '../../src/core/wechatArticle.ts'
import { saveItem } from '../../src/channels/service.ts'
import { createStagedArticle } from '../stagedArticle.ts'

test('本地采纳的新句子记在 item.json；MCP 整篇写回不标虚线并清掉旧标记', async () => {
  const article = createStagedArticle('_generated-mark')
  try {
    const meta = readItemMeta('wechat', article.id)
    const kept = '一段可核对的测试内容。'
    const fresh = '模型新写的句子。'
    const saved = saveWechatArticle(
      article.id,
      {
        blocks: [{ type: 'paragraph', text: `${kept}${fresh}` }],
        generatedText: `${kept}${fresh}`,
      },
      meta?.revision,
    )
    expect(saved.ok).toBe(true)
    if (!saved.ok) return
    expect(saved.data.generated).toEqual([fresh])
    const content = JSON.parse(readFileSync(article.sourcePath, 'utf8')) as Record<string, unknown>
    expect(content.generated).toBeUndefined()
    expect(content.generatedText).toBeUndefined()
    const edited = saveWechatArticle(
      article.id,
      { blocks: [{ type: 'paragraph', text: `${kept}作者改过了。` }] },
      saved.data.revision,
    )
    expect(edited.ok).toBe(true)
    if (!edited.ok) return
    expect(edited.data.generated).toEqual([])

    const again = readItemMeta('wechat', article.id)
    const beforeMcp = saveWechatArticle(
      article.id,
      {
        blocks: [{ type: 'paragraph', text: `${kept}本地模型写的句子。` }],
        generatedText: `${kept}本地模型写的句子。`,
      },
      again?.revision,
    )
    expect(beforeMcp.ok).toBe(true)
    if (!beforeMcp.ok) return
    expect(readItemMeta('wechat', article.id)?.generated).toEqual(['本地模型写的句子。'])
    const written = saveItem(
      'wechat',
      article.id,
      { blocks: [{ type: 'paragraph', text: `${kept}接口写入的句子。` }] },
      beforeMcp.data.revision,
    )
    const result = await written
    expect(result.ok).toBe(true)
    expect(readItemMeta('wechat', article.id)?.generated).toEqual([])
  } finally {
    article.cleanup()
  }
})
