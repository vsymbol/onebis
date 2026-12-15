export const LLM_IDLE_MS = 15 * 60_000

export type LlmPhase =
  | 'weights-missing'
  | 'unloaded'
  | 'loading'
  | 'ready'
  | 'generating'
  | 'unloading'
  | 'failed'

export const LLM_PHASE_LABEL: Record<LlmPhase, string> = {
  'weights-missing': '模型未就绪',
  unloaded: '未加载',
  loading: '正在加载',
  ready: '就绪',
  generating: '正在生成',
  unloading: '正在释放',
  failed: '失败',
}

export type LlmFacts = {
  venvReady: boolean
  weightsReady: boolean
  pidAlive: boolean
  listening: boolean
  generating: boolean
  unloading: boolean
  error: string | null
  idleUntil: number | null
  now: number
}

export function llmPhase(facts: LlmFacts): LlmPhase {
  if (facts.unloading) return 'unloading'
  if (facts.error && !facts.listening && !facts.pidAlive) return 'failed'
  if (!facts.venvReady || !facts.weightsReady) return 'weights-missing'
  if (facts.generating) return 'generating'
  if (facts.listening) return 'ready'
  if (facts.pidAlive) return 'loading'
  return 'unloaded'
}

export function llmStatusLine(phase: LlmPhase, idleUntil: number | null, now: number): string {
  if (phase !== 'ready' || idleUntil == null || idleUntil <= now) return LLM_PHASE_LABEL[phase]
  const remain = idleUntil - now
  if (remain >= 60_000) return `就绪 · ${Math.ceil(remain / 60_000)} 分钟后释放`
  return `就绪 · ${Math.max(1, Math.ceil(remain / 1000))} 秒后释放`
}

export type LlmDetailText = {
  weightsMissing: string
  unloaded: string
  loading: string
  ready: string
  readyIdle: (remain: string) => string
  generating: string
  unloading: string
  failed: (error: string) => string
  failedPlain: string
  remainMin: (n: number) => string
  remainSec: (n: number) => string
}

export const LLM_DETAIL_ZH: LlmDetailText = {
  weightsMissing: '模型文件准备好后即可加载',
  unloaded: '选择“加载”，把模型载入内存，完成后即可生成',
  loading: '正在加载模型，完成后即可生成',
  ready: '模型已载入内存，可以生成',
  readyIdle: (remain) => `模型已载入内存，可以生成；若继续空闲，将在 ${remain}后释放`,
  generating: '正在生成本次内容',
  unloading: '正在释放模型内存',
  failed: (error) => `加载失败：${error}，请重试`,
  failedPlain: '加载失败，请重试',
  remainMin: (n) => `${n} 分钟`,
  remainSec: (n) => `${n} 秒`,
}

function idleRemain(idleUntil: number, now: number, text: LlmDetailText): string {
  const remain = idleUntil - now
  if (remain >= 60_000) return text.remainMin(Math.ceil(remain / 60_000))
  return text.remainSec(Math.max(1, Math.ceil(remain / 1000)))
}

export function llmPluginDetail(
  phase: LlmPhase,
  idleUntil: number | null,
  now: number,
  error: string | null,
  text: LlmDetailText = LLM_DETAIL_ZH,
): string {
  switch (phase) {
    case 'weights-missing':
      return text.weightsMissing
    case 'unloaded':
      return text.unloaded
    case 'loading':
      return text.loading
    case 'ready':
      if (idleUntil == null || idleUntil <= now) return text.ready
      return text.readyIdle(idleRemain(idleUntil, now, text))
    case 'generating':
      return text.generating
    case 'unloading':
      return text.unloading
    case 'failed': {
      const reason = error?.trim()
      return reason ? text.failed(reason) : text.failedPlain
    }
  }
}

export type LlmWriteStream = 'loading' | 'generating'
export type LlmWritingKind = LlmWriteStream | null

export type LlmGenerateHandlers = {
  onDelta: (text: string, index?: number) => void
  onReasoning?: (text: string) => void
  onStatus?: (status: LlmWriteStream) => void
  signal?: AbortSignal
}

export function llmChipPhase(
  writingKind: LlmWritingKind,
  source: 'plugin' | 'remote',
  phase: LlmPhase,
  configured: boolean,
): LlmPhase {
  if (writingKind === 'loading') return 'loading'
  if (writingKind === 'generating') return 'generating'
  if (source === 'plugin') return phase
  return configured ? 'ready' : 'unloaded'
}

export function llmChipBusy(phase: LlmPhase): boolean {
  return phase === 'loading' || phase === 'generating' || phase === 'unloading' || phase === 'failed'
}

export type LlmAvailabilityText = {
  ready: string
  loading: string
  unloading: string
  failed: string
  weightsMissing: string
  idle: string
  remote: (model: string) => string
}

export const LLM_AVAILABILITY_ZH: LlmAvailabilityText = {
  ready: '在稿件中选择“写稿”，即可使用已载入的本机模型',
  loading: '正在加载本机模型，完成后即可在稿件中选择“写稿”',
  unloading: '正在释放模型内存，完成后重新加载即可写稿',
  failed: '本机模型加载失败，请重新加载后再写稿',
  weightsMissing: '模型文件尚未准备好，准备完成并加载后即可写稿',
  idle: '可以先加载模型，也可以直接选择“写稿”，系统会先加载模型',
  remote: (model) => `在稿件中选择“写稿”后，将通过已保存的外部接口请求 ${model}`,
}

export function llmAvailabilityLine(
  source: 'plugin' | 'remote',
  phase: LlmPhase,
  model: string,
  text: LlmAvailabilityText = LLM_AVAILABILITY_ZH,
): string {
  if (source === 'plugin') {
    switch (phase) {
      case 'ready':
      case 'generating':
        return text.ready
      case 'loading':
        return text.loading
      case 'unloading':
        return text.unloading
      case 'failed':
        return text.failed
      case 'weights-missing':
        return text.weightsMissing
      default:
        return text.idle
    }
  }
  return text.remote(model)
}
