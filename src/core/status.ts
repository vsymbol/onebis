export const STAGES = ['draft', 'review', 'published'] as const
export type Stage = (typeof STAGES)[number]

export const QUEUE_STAGES = ['draft', 'review'] as const
export type QueueStage = (typeof QUEUE_STAGES)[number]

export const STAGE_LABEL: Record<Stage, string> = {
  draft: '起草',
  review: '审校',
  published: '发布',
}

/** 不含自身。自身是幂等转换，由 allowsStage 单独放行。 */
export const STAGE_TRANSITIONS: Record<Stage, readonly Stage[]> = {
  draft: ['review'],
  review: ['draft', 'published'],
  published: ['draft', 'review'],
}

const EXPORTABLE_STAGES = ['review', 'published'] as const
export type ExportableStage = (typeof EXPORTABLE_STAGES)[number]

export function isStage(value: unknown): value is Stage {
  return typeof value === 'string' && (STAGES as readonly string[]).includes(value)
}

export function isQueueStage(value: string): value is QueueStage {
  return (QUEUE_STAGES as readonly string[]).includes(value)
}

export function isExportableStage(stage: string): stage is ExportableStage {
  return (EXPORTABLE_STAGES as readonly string[]).includes(stage)
}

export function allowsStage(from: Stage, to: Stage): boolean {
  return from === to || STAGE_TRANSITIONS[from].includes(to)
}

export function isPublishedBehind(stage: Stage, revision: string, publishedRevision: string | null): boolean {
  return stage === 'published' && revision !== publishedRevision
}

export type StageRecord = {
  stage: Stage
  publishedAt: string | null
  publishedRevision: string | null
}

/**
 * 进入发布：publishedAt 为空则写当天，publishedRevision 写当前 revision。
 * 已经是发布且正文 revision 和发布时不同：刷新这两项，表示改完又发了一次。
 * 离开发布：保留上次的 publishedAt 和 publishedRevision。
 */
export function applyStageRecord(input: {
  from: Stage
  to: Stage
  revision: string
  publishedAt: string | null
  publishedRevision: string | null
  today: string
}): StageRecord | { error: 'invalid_transition' } {
  if (!allowsStage(input.from, input.to)) return { error: 'invalid_transition' }
  const republish = input.to === 'published' && input.from === 'published' && input.revision !== input.publishedRevision
  if (input.to === 'published' && (input.from !== 'published' || republish)) {
    return {
      stage: 'published',
      publishedAt: republish ? input.today : (input.publishedAt ?? input.today),
      publishedRevision: input.revision,
    }
  }
  return {
    stage: input.to,
    publishedAt: input.publishedAt,
    publishedRevision: input.publishedRevision,
  }
}

/** 列表：未发布在前、编号从新到旧；已发布沉底，组内同样从新到旧。 */
function compareStudioListItems<T extends { id: string; stage: Stage }>(a: T, b: T): number {
  const aDone = a.stage === 'published' ? 1 : 0
  const bDone = b.stage === 'published' ? 1 : 0
  if (aDone !== bDone) return aDone - bDone
  return b.id.localeCompare(a.id, 'en', { numeric: true })
}

export function sortStudioList<T extends { id: string; stage: Stage }>(items: readonly T[]): T[] {
  return [...items].sort(compareStudioListItems)
}
