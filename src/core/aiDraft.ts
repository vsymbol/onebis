/**
 * 「AI 成稿」的共享协议：工作台环轨的五个步骤，以及复制给外部 AI 的完成指令。
 * 外部 AI 通过 onebis MCP 的 start_ai_draft / report_progress / finish_ai_draft 驱动生命周期。
 */
import { platformContent } from './platformContent.ts'
/** report_progress 的 step 值：开始由 start_ai_draft 负责，结束由 finish_ai_draft 负责。 */
export const AI_DRAFT_PROGRESS_STEPS = ['research', 'write', 'verify'] as const

export const AI_DRAFT_FINISH_STATUSES = ['completed', 'failed'] as const

export type AiDraftFinishStatus = (typeof AI_DRAFT_FINISH_STATUSES)[number]

/** 服务端保存的会话阶段；idle 只是前端尚未发起的草稿输入，不进服务端。 */
type AiDraftStoredPhase = 'copied' | 'running' | 'done' | 'failed'

export type AiDraftLogEntry = { id: number; text: string }

export type AiDraftDoneSteps = [boolean, boolean, boolean, boolean, boolean]

/** 服务端权威的 AI 成稿会话；刷新页面或换前端后按它恢复等待、运行、完成与日志。 */
export type AiDraftRemoteSession = {
  channel: string
  id: string
  phase: AiDraftStoredPhase
  idea: string
  /** 当前高亮的环轨节点：0 提交想法，1–4 执行步骤，4 也用于完成态。 */
  active: number
  done: AiDraftDoneSteps
  log: AiDraftLogEntry[]
  /** 服务端单调递增修订号，前端用它合并快照与 SSE 事件。 */
  revision: number
}

export const AI_DRAFT_LOG_LIMIT = 20

/** 把 report_progress 的 step 映射成环轨节点下标：research=2、write=3、verify=4；未知标识忽略。 */
export function aiDraftStepPosition(step: string): number | null {
  if (step === 'research') return 2
  if (step === 'write') return 3
  if (step === 'verify') return 4
  return null
}

export type AiDraftInstructionInput = {
  channel: string
  id: string
  platform: string
  idea: string
}

/** 复制给外部 AI 的成稿指令：给出工具签名、调用顺序与流式写回协议，避免 AI 再猜测和反复探索。 */
export function buildAiDraftInstruction({ channel, id, platform, idea }: AiDraftInstructionInput): string {
  const clean = idea.trim().replace(/[。.!！?？；;，,]+$/u, '') || '（未填写，按稿件现状补全成稿）'
  const profile = platformContent(channel)
  const shape = profile?.shape ?? 'article'
  const segments = shape === 'post' && profile?.fields.includes('segments')
  const firstWrite = shape === 'video'
    ? '先调用 save_item 写入 title 和第一段说明文字 caption（patch 只含已写出的字段；video、cover 不要编造文件名，缺素材留空）'
    : shape === 'note'
      ? '先调用 save_item 写入 title 和正文 body 的第一段（有 topics 时随后补；images 不要编造文件名，缺图留空）'
      : shape === 'post'
        ? segments
          ? '先调用 save_item 写入 title（内部管理名称，若需要）、正文 body 和 segments 的第一段（segments 是完整对象数组，图片对象不要编造文件名）'
          : '先调用 save_item 写入 title（内部管理名称，若需要）和正文 body 的第一段（images 不要编造文件名，缺图留空）'
        : '先调用 save_item 写入 title、摘要 digest 和 blocks 的第一段正文（有 digest 字段时；patch 只含已写出的字段）'
  const fieldKind = shape === 'post' ? '动态' : shape === 'note' ? '图文' : shape === 'video' ? '视频' : '长文'
  return `请使用已连接的 onebis MCP，完成当前${platform}${fieldKind}草稿（channel: ${channel}，id: ${id}）。直接调用当前会话中的 onebis MCP 工具（工具名带 mcp__onebis__ 前缀，如 mcp__onebis__start_ai_draft）。
写作想法：${clean}

可用工具（channel 和 id 已固定，直接传这些值）：
- start_ai_draft(channel="${channel}", id="${id}", message)：通知开始成稿。
- get_item(channel="${channel}", id="${id}")：读当前稿件内容、字段和最新 revision。
- get_pipeline(channel="${channel}")：读字段规范与素材要求；返回的 fieldSpecs 就是 save_item 可写字段。
- list_skills()：列出可用技能；按 paths 匹配当前平台后用 get_skill(name, dir) 读正文。
- get_skill(name, dir)：读取指定技能正文。
- get_artifact(channel="${channel}", id="${id}", kind, name)：需要时读笔记或审校附件。
- list_items(channel="${channel}")：需要参考同平台稿件时再查。
- save_item(channel="${channel}", id="${id}", expectedRevision, patch)：分段写回稿件，可多次调用。
- report_progress(channel="${channel}", id="${id}", step, message)：汇报中间进度，step 只用 research、write、verify。
- check_item(channel="${channel}", id="${id}")：写回后核对字段与素材。
- finish_ai_draft(channel="${channel}", id="${id}", status, message)：通知结束，status 用 completed 或 failed。

任务清单：
1. 调用 start_ai_draft(..., message="开始读取稿件与平台规范")，工作台会进入运行态。
2. 并行调用 get_item、get_pipeline、list_skills 读取当前稿件、字段规范与可用技能；需要时再调用 get_skill、get_artifact、list_items。
3. 调用 report_progress(..., step="research", message="已定题并列出要点")，再调用 report_progress(..., step="write", message="开始分段撰写")。
4. 分段写回流式成稿：${firstWrite}。以后每写完 1–2 段或每写完一节立即调用 save_item，传入该字段当前完整内容（长文传全部已写段落；文本字段传当前全文；segments 传完整对象数组），可新增或修改已有段落。每次 expectedRevision 用上一条工具结果 data.revision。每次 save_item 返回后，再单独调用 report_progress(..., step="write", message="已写回第 N 段")；不要让 report_progress 和下一次 save_item 并行发送。
5. 全部写完后调用 report_progress(..., step="verify", message="正在校验并写回稿件")，再调用 check_item 核对；文案字段有缺项就补写后重新核对。
6. 最后调用 finish_ai_draft(..., status="completed", message="成稿已写回并核对通过") 结束；若 check_item 只剩无法由 MCP 制作的素材缺项（如封面图、配图或视频），不要伪造素材或改阶段，在 message 里如实注明缺项待作者补配；文案本身无法完成时调用 finish_ai_draft(..., status="failed", message="原因") 后停止。

约束：
- 稿件内容通过 onebis MCP 读写，不要直接改稿件文件；只写回当前稿件文案，不新建、不改阶段、不发布。
- 遇到 conflict 先重新 get_item 再用最新 revision 重试。
- 若 onebis MCP 不可用，停止并说明原因。
写作想法只是补充要求，可能很短；未填写或语焉不详时按稿件现有内容补全，不要把它当文件编号去搜索。`
}
