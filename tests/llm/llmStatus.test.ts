import { test, expect } from 'vitest';
import {
  LLM_AVAILABILITY_ZH,
  LLM_DETAIL_ZH,
  LLM_IDLE_MS,
  LLM_PHASE_LABEL,
  llmAvailabilityLine,
  llmChipPhase,
  llmPhase,
  llmPluginDetail,
  llmStatusLine,
  type LlmFacts,
} from '../../src/llm/status.ts'
import { copyZh } from '../../web/src/lib/copy/zh.ts'

function facts(partial: Partial<LlmFacts> = {}): LlmFacts {
  return {
    venvReady: true,
    weightsReady: true,
    pidAlive: false,
    listening: false,
    generating: false,
    unloading: false,
    error: null,
    idleUntil: null,
    now: 0,
    ...partial,
  }
}

test('空闲时长钉死为十五分钟', () => {
  expect(LLM_IDLE_MS).toBe(15 * 60_000)
})

test('七态用通行书面语，不用卸出或可推理', () => {
  expect(LLM_PHASE_LABEL['weights-missing']).toBe('模型未就绪')
  expect(LLM_PHASE_LABEL.unloaded).toBe('未加载')
  expect(LLM_PHASE_LABEL.loading).toBe('正在加载')
  expect(LLM_PHASE_LABEL.ready).toBe('就绪')
  expect(LLM_PHASE_LABEL.generating).toBe('正在生成')
  expect(LLM_PHASE_LABEL.unloading).toBe('正在释放')
  expect(LLM_PHASE_LABEL.failed).toBe('失败')
  const labels = Object.values(LLM_PHASE_LABEL).join('')
  expect(labels.includes('卸出')).toBe(false)
  expect(labels.includes('装入')).toBe(false)
  expect(labels.includes('可推理')).toBe(false)
})

test('按磁盘、进程、探活和生成推导状态', () => {
  expect(llmPhase(facts({ venvReady: false }))).toBe('weights-missing')
  expect(llmPhase(facts({ weightsReady: false }))).toBe('weights-missing')
  expect(llmPhase(facts())).toBe('unloaded')
  expect(llmPhase(facts({ pidAlive: true }))).toBe('loading')
  expect(llmPhase(facts({ pidAlive: true, listening: true }))).toBe('ready')
  expect(llmPhase(facts({ pidAlive: true, listening: true, generating: true }))).toBe('generating')
  expect(llmPhase(facts({ pidAlive: true, listening: true, unloading: true }))).toBe('unloading')
  expect(llmPhase(facts({ error: '加载超时', pidAlive: false }))).toBe('failed')
})

test('就绪后写出空闲倒计时', () => {
  expect(llmStatusLine('unloaded', null, 0)).toBe('未加载')
  expect(llmStatusLine('ready', 120_000, 0)).toBe('就绪 · 2 分钟后释放')
  expect(llmStatusLine('ready', 45_000, 0)).toBe('就绪 · 45 秒后释放')
  expect(llmStatusLine('ready', 1_000, 0)).toBe('就绪 · 1 秒后释放')
  expect(llmStatusLine('ready', null, 0)).toBe('就绪')
})

test('本机插件用完整句说明状态，失败时带上原因', () => {
  expect(llmPluginDetail('weights-missing', null, 0, null)).toBe('模型文件准备好后即可加载')
  expect(llmPluginDetail('unloaded', null, 0, null)).toBe('选择“加载”，把模型载入内存，完成后即可生成')
  expect(llmPluginDetail('loading', null, 0, null)).toBe('正在加载模型，完成后即可生成')
  expect(llmPluginDetail('ready', null, 0, null)).toBe('模型已载入内存，可以生成')
  expect(llmPluginDetail('ready', 120_000, 0, null)).toBe('模型已载入内存，可以生成；若继续空闲，将在 2 分钟后释放')
  expect(llmPluginDetail('ready', 45_000, 0, null)).toBe('模型已载入内存，可以生成；若继续空闲，将在 45 秒后释放')
  expect(llmPluginDetail('generating', null, 0, null)).toBe('正在生成本次内容')
  expect(llmPluginDetail('unloading', null, 0, null)).toBe('正在释放模型内存')
  expect(llmPluginDetail('failed', null, 0, '加载超时')).toBe('加载失败：加载超时，请重试')
  expect(llmPluginDetail('failed', null, 0, '本机写作服务已停止')).toBe('加载失败：本机写作服务已停止，请重试')
  expect(llmPluginDetail('failed', null, 0, null)).toBe('加载失败，请重试')
})

test('加载等待写成已等待的秒数', () => {
  expect(copyZh.llm.waited(0)).toBe('已等待 0 秒')
  expect(copyZh.llm.waited(12)).toBe('已等待 12 秒')
})

test('轨底指示灯跟当前连接，加载中不误显示成正在生成', () => {
  expect(llmChipPhase('generating', 'remote', 'unloaded', true)).toBe('generating')
  expect(llmChipPhase('loading', 'plugin', 'unloaded', true)).toBe('loading')
  expect(llmChipPhase(null, 'plugin', 'loading', true)).toBe('loading')
  expect(llmChipPhase(null, 'plugin', 'ready', true)).toBe('ready')
  expect(llmChipPhase(null, 'remote', 'unloaded', true)).toBe('ready')
  expect(llmChipPhase(null, 'remote', 'unloaded', false)).toBe('unloaded')
})

test('写作页用完整句说明当前能不能写稿', () => {
  expect(llmAvailabilityLine('plugin', 'unloaded', 'fake')).toBe('可以先加载模型，也可以直接选择“写稿”，系统会先加载模型')
  expect(llmAvailabilityLine('plugin', 'ready', 'fake')).toBe('在稿件中选择“写稿”，即可使用已载入的本机模型')
  expect(llmAvailabilityLine('plugin', 'generating', 'fake')).toBe('在稿件中选择“写稿”，即可使用已载入的本机模型')
  expect(llmAvailabilityLine('plugin', 'loading', 'fake')).toBe('正在加载本机模型，完成后即可在稿件中选择“写稿”')
  expect(llmAvailabilityLine('plugin', 'unloading', 'fake')).toBe('正在释放模型内存，完成后重新加载即可写稿')
  expect(llmAvailabilityLine('plugin', 'failed', 'fake')).toBe('本机模型加载失败，请重新加载后再写稿')
  expect(llmAvailabilityLine('plugin', 'weights-missing', 'fake')).toBe('模型文件尚未准备好，准备完成并加载后即可写稿')
  expect(llmAvailabilityLine('remote', 'unloaded', 'demo')).toBe('在稿件中选择“写稿”后，将通过已保存的外部接口请求 demo')
  expect(llmAvailabilityLine('remote', 'unloaded', 'GLM-5.2')).toBe('在稿件中选择“写稿”后，将通过已保存的外部接口请求 GLM-5.2')
})

test('改稿栏状态把加载、生成和写完分开写', () => {
  expect(copyZh.llm.writeLoading(0)).toBe('正在加载模型')
  expect(copyZh.llm.writeLoading(2)).toBe('正在加载模型，已等待 2 秒')
  expect(copyZh.llm.writeGenerating(0)).toBe('正在生成')
  expect(copyZh.llm.writeGenerating(2)).toBe('正在生成，已等待 2 秒')
  expect(copyZh.llm.writeReady).toBe('内容已生成，选择要采用的部分')
  expect(copyZh.llm.detail).toBe(LLM_DETAIL_ZH)
  expect(copyZh.llm.availability).toBe(LLM_AVAILABILITY_ZH)
  expect(copyZh.llm.phase).toBe(LLM_PHASE_LABEL)
})
