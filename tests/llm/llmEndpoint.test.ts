import { mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test, expect } from 'vitest'
import {
  activeEndpoint,
  applyEndpointPatch,
  chatCompletionsUrl,
  defaultStored,
  loadStored,
  modelsUrl,
  newRemote,
  patchedRemote,
  pluginEndpoint,
  publicEndpoint,
  saveStored,
  writingLine,
} from '../../src/llm/endpoint.ts'
import { memoryRemoteSecrets } from '../../src/llm/remoteSecrets.ts'

const plugin = pluginEndpoint('127.0.0.1', 8801, 'local')

function remote(id = 'remote-a', overrides: Partial<Parameters<typeof newRemote>[1]> = {}) {
  return newRemote(
    id,
    {
      name: 'DeepSeek 写作',
      baseUrl: 'https://api.example.com/v1',
      model: 'demo',
      ...overrides,
    },
    true,
  )
}

function storedWithRemotes() {
  const first = remote()
  const second = remote('remote-b', { name: '备用接口', baseUrl: 'https://api.backup.test/v1', model: 'backup' })
  return {
    ...defaultStored(),
    source: 'remote' as const,
    remoteId: first.id,
    remotes: [first, second],
  }
}

test('调用地址归一成 OpenAI 兼容 /v1，并给出 models 探测地址', () => {
  expect(chatCompletionsUrl('127.0.0.1:8801')).toBe('http://127.0.0.1:8801/v1/chat/completions')
  expect(chatCompletionsUrl('http://127.0.0.1:8801/v1/')).toBe('http://127.0.0.1:8801/v1/chat/completions')
  expect(modelsUrl('http://127.0.0.1:8801/v1')).toBe('http://127.0.0.1:8801/v1/models')
})

test('默认走本机插件 8B；本机激活值来自插件，不读外部字段', () => {
  const stored = defaultStored()
  expect(stored.source).toBe('plugin')
  expect(stored.pluginId).toBe('qwen3-8b-mlx-8bit')
  expect(stored.remoteId).toBe(null)
  expect(stored.remotes).toEqual([])
  expect(stored.write).toEqual({ temperature: null, maxTokens: 2048 })
  expect(stored.idleMinutes).toBe(15)
  const active = activeEndpoint(stored, plugin)
  expect(active.baseUrl).toBe('http://127.0.0.1:8801/v1')
  expect(active.model).toBe('local')
  expect(active.apiKey).toBe('')
  const view = publicEndpoint(stored, plugin)
  expect(view.source).toBe('plugin')
  expect(view.baseUrl).toBe(plugin.baseUrl)
  expect(view.model).toBe('local')
  expect(view.apiKeySet).toBe(false)
})

test('多个外部连接按 ID 选择，切回本机后仍保留全部连接和密钥状态', () => {
  const stored = storedWithRemotes()
  const secrets = memoryRemoteSecrets({ 'remote-a': 'secret-a', 'remote-b': 'secret-b' })
  expect(activeEndpoint(stored, plugin, secrets.get('remote-a')).apiKey).toBe('secret-a')
  const switched = applyEndpointPatch(stored, { source: 'remote', remoteId: 'remote-b' })
  expect(switched.remoteId).toBe('remote-b')
  expect(activeEndpoint(switched, plugin, secrets.get('remote-b')).model).toBe('backup')
  const back = applyEndpointPatch(switched, { source: 'plugin', pluginId: 'qwen3-14b-mlx-8bit' })
  expect(back.source).toBe('plugin')
  expect(back.pluginId).toBe('qwen3-14b-mlx-8bit')
  expect(back.remotes).toHaveLength(2)
  expect(back.remoteId).toBe('remote-b')
  expect(activeEndpoint(back, plugin).model).toBe('local')
  const again = applyEndpointPatch(back, { source: 'remote', remoteId: 'remote-a' })
  expect(again.remoteId).toBe('remote-a')
  expect(again.remotes[0]?.apiKeySet).toBe(true)
  const view = publicEndpoint(again, plugin)
  expect(view.remotes).toHaveLength(2)
  expect(JSON.stringify(view).includes('secret-a')).toBe(false)
})

test('选择不存在的连接会被拒绝', () => {
  expect(() => applyEndpointPatch(defaultStored(), { source: 'remote' })).toThrow(/请选择一个已保存/)
  expect(() => applyEndpointPatch(storedWithRemotes(), { source: 'remote', remoteId: 'missing' })).toThrow(
    /外部接口不存在或已删除/,
  )
})

test('新增和编辑校验名称、地址、模型，密钥状态与密钥值分离', () => {
  expect(() => newRemote('x', { name: ' ', baseUrl: 'https://a.test', model: 'm' }, false)).toThrow(/连接名称/)
  expect(() => newRemote('x', { name: 'A', baseUrl: '', model: 'm' }, false)).toThrow(/接口地址/)
  expect(() => newRemote('x', { name: 'A', baseUrl: 'https://a.test', model: ' ' }, false)).toThrow(/模型名称/)
  const created = newRemote('x', { name: 'A', baseUrl: 'https://a.test', model: 'm', apiKey: 'secret' }, true)
  expect(created).not.toHaveProperty('apiKey')
  expect(created.apiKeySet).toBe(true)
  const renamed = patchedRemote(created, { name: 'B', apiKey: 'new-secret' })
  expect(renamed.name).toBe('B')
  expect(renamed.apiKeySet).toBe(true)
  const cleared = patchedRemote(renamed, { clearKey: true })
  expect(cleared.apiKeySet).toBe(false)
  expect(() => patchedRemote(created, { clearKey: true, apiKey: 'x' })).toThrow(/不能同时/)
})

test('用户配置文件只保存非密钥字段，读写后保持多连接结构', () => {
  const dir = mkdtempSync(join(tmpdir(), 'onebis-llm-ep-'))
  const file = join(dir, 'llm.json')
  try {
    saveStored(file, storedWithRemotes())
    const loaded = loadStored(file)
    expect(loaded.remotes).toHaveLength(2)
    expect(loaded.remoteId).toBe('remote-a')
    expect(loaded.remotes[0]?.name).toBe('DeepSeek 写作')
    const disk = readFileSync(file, 'utf8')
    expect(disk).toMatch(/"remoteId": "remote-a"/)
    expect(disk).not.toContain('secret-a')
    expect(disk).not.toContain('"apiKey"')
    if (process.platform !== 'win32') expect(statSync(file).mode & 0o777).toBe(0o600)
    expect(readdirSync(dir)).toEqual(['llm.json'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('未知本机模型和失效的当前外部 ID 会报错', () => {
  const dir = mkdtempSync(join(tmpdir(), 'onebis-llm-ep-'))
  const file = join(dir, 'llm.json')
  try {
    writeFileSync(file, JSON.stringify({ source: 'plugin', pluginId: 'nope', remotes: [] }))
    expect(() => loadStored(file)).toThrow(/未找到指定的本机模型/)
    writeFileSync(file, JSON.stringify({ source: 'remote', pluginId: 'qwen3-8b-mlx-8bit', remoteId: 'gone', remotes: [] }))
    expect(() => loadStored(file)).toThrow(/外部接口不存在或已删除/)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('写稿参数与空闲时间是全局设置，切换连接时保留', () => {
  const tuned = applyEndpointPatch(defaultStored(), { source: 'plugin', temperature: 0.2, maxTokens: 512 })
  const withIdle = applyEndpointPatch(tuned, { source: 'plugin', idleMinutes: 5 })
  const next = applyEndpointPatch(withIdle, { source: 'plugin', temperature: 0.9 })
  expect(next.write).toEqual({ temperature: 0.9, maxTokens: 512 })
  expect(next.idleMinutes).toBe(5)
  const resetTemperature = applyEndpointPatch(next, { source: 'plugin', temperature: null })
  expect(resetTemperature.write).toEqual({ temperature: null, maxTokens: 512 })
  expect(() => applyEndpointPatch(next, { source: 'plugin', temperature: 2.1 })).toThrow(/温度/)
  expect(() => applyEndpointPatch(next, { source: 'plugin', maxTokens: 8193 })).toThrow(/最大输出 Token/)
  expect(() => applyEndpointPatch(next, { source: 'plugin', idleMinutes: 0 })).toThrow(/空闲时间/)
  expect(() => applyEndpointPatch(next, { source: 'plugin', idleMinutes: 61 })).toThrow(/空闲时间/)
})

test('本机模型只接受钉死的 8B 与 14B', () => {
  expect(() => applyEndpointPatch(defaultStored(), { source: 'plugin', pluginId: 'qwen3.5-9b' })).toThrow(
    /未找到指定的本机模型/,
  )
  expect(applyEndpointPatch(defaultStored(), { source: 'plugin' }).pluginId).toBe('qwen3-8b-mlx-8bit')
})

test('轨底文案：本机看插件态，远端空闲不说话，生成中统一为正在生成', () => {
  expect(writingLine('plugin', '未加载', null)).toBe('未加载')
  expect(writingLine('remote', '未加载', null)).toBe('')
  expect(writingLine('remote', '未加载', 'generating')).toBe('正在生成')
  expect(writingLine('plugin', '未加载', 'loading')).toBe('正在加载')
})
