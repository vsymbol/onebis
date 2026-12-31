import { expect, test } from 'vitest'
import { aiDraftStepPosition, buildAiDraftInstruction } from '../../src/core/aiDraft.ts'

test('进度步骤只接受中间阶段标识，未知值不改变环轨', () => {
  expect(aiDraftStepPosition('research')).toBe(2)
  expect(aiDraftStepPosition('write')).toBe(3)
  expect(aiDraftStepPosition('verify')).toBe(4)
  expect(aiDraftStepPosition('read')).toBeNull()
  expect(aiDraftStepPosition('done')).toBeNull()
  expect(aiDraftStepPosition('other')).toBeNull()
})

test('复制指令直接给出开始、分段写回与结束协议', () => {
  const text = buildAiDraftInstruction({
    channel: 'wechat',
    id: '01',
    platform: '公众号',
    idea: '写一篇讲透 AI 写作工作流的文章。',
  })
  expect(text).toContain('公众号')
  expect(text).toContain('channel: wechat，id: 01')
  expect(text).toContain('写作想法：写一篇讲透 AI 写作工作流的文章\n')
  expect(text).toContain('直接调用当前会话中的 onebis MCP 工具')
  expect(text).toContain('mcp__onebis__start_ai_draft')
  expect(text).not.toContain('不要先分析步骤')
  expect(text).not.toContain('不要查看工具列表')
  expect(text).not.toContain('不要重复调用已读过的工具')
  expect(text).not.toContain('尽快开始写第一段')
  for (const tool of [
    'start_ai_draft',
    'report_progress',
    'finish_ai_draft',
    'get_item',
    'get_pipeline',
    'list_skills',
    'get_skill',
    'save_item',
    'check_item',
    'get_artifact',
  ]) {
    expect(text).toContain(tool)
  }
  for (const step of ['research', 'write', 'verify']) expect(text).toContain(`step="${step}"`)
  expect(text).toContain('status="completed"')
  expect(text).toContain('status="failed"')
  expect(text).toContain('channel="wechat"')
  expect(text).toContain('expectedRevision')
  expect(text).toContain('data.revision')
  expect(text).toContain('分段写回流式成稿')
  expect(text).toContain('每写完 1–2 段或每写完一节立即调用 save_item')
  expect(text).not.toContain('每写完 1 段立即调用 save_item')
  expect(text).not.toContain('不要攒两段')
  expect(text).toContain('可新增或修改已有段落')
  expect(text).not.toContain('不要无故重写已经写好的段落')
  expect(text).not.toContain('若前后矛盾必须修正旧段落')
  expect(text).toContain('不要让 report_progress 和下一次 save_item 并行发送')
  expect(text).toContain('已写回第 N 段')
  expect(text).toContain('封面图')
  expect(text).toContain('start_ai_draft(channel="wechat", id="01", message)')
  expect(text).toContain('message="开始读取稿件与平台规范"')
  expect(text).not.toContain('第一步立即调用 start_ai_draft')
  expect(text).toContain('不要把它当文件编号去搜索')
  expect(text).not.toContain('Bash')
  expect(text).toContain('稿件内容通过 onebis MCP 读写，不要直接改稿件文件')
  expect(text).toContain('只写回当前稿件文案，不新建、不改阶段、不发布')
  expect(text).not.toContain('不要新建稿件、修改阶段或发布')
  expect(text).not.toContain('save_item 只写该平台 fieldSpecs 里的字段')
})


test('复制指令按平台内容形态补全字段写法，动态、图文和视频不缺素材约束', () => {
  const x = buildAiDraftInstruction({ channel: 'x', id: '01', platform: 'X', idea: '写一条短帖。' })
  expect(x).toContain('动态草稿')
  expect(x).toContain('正文 body 的第一段')
  expect(x).toContain('images 不要编造文件名')
  const note = buildAiDraftInstruction({ channel: 'xiaohongshu', id: '01', platform: '小红书', idea: '写一篇图文笔记。' })
  expect(note).toContain('图文草稿')
  expect(note).toContain('title')
  expect(note).toContain('body')
  expect(note).toContain('images 不要编造文件名')
  const video = buildAiDraftInstruction({ channel: 'douyin', id: '01', platform: '抖音', idea: '写一条视频说明。' })
  expect(video).toContain('视频草稿')
  expect(video).toContain('caption')
  expect(video).toContain('video、cover 不要编造文件名')
  expect(video).toContain('每写完 1–2 段或每写完一节')
  expect(video).not.toContain('改写已有内容时闪一次更新提示')
  const jike = buildAiDraftInstruction({ channel: 'jike', id: '01', platform: '即刻', idea: '写一条动态。' })
  expect(jike).toContain('segments')
  expect(jike).toContain('完整对象数组')
})
