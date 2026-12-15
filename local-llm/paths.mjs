import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import os from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const LLM_ROOT = dirname(fileURLToPath(import.meta.url))
export const CATALOG = JSON.parse(readFileSync(join(LLM_ROOT, 'model.json'), 'utf8'))
export const PLUGINS = CATALOG.models
export const DEFAULT_PLUGIN_ID = CATALOG.defaultId
export const VENV_DIR = join(LLM_ROOT, '.venv')
export const VENV_PYTHON = join(VENV_DIR, 'bin', 'python')
export const REQUIREMENTS = join(LLM_ROOT, 'requirements.txt')
export const RUNTIME_DIR = join(LLM_ROOT, 'runtime')
export const RUNTIME_PID = join(RUNTIME_DIR, 'server.pid')
export const RUNTIME_LOG = join(RUNTIME_DIR, 'server.log')
export const RUNTIME_USAGE = join(RUNTIME_DIR, 'usage.jsonl')
export const RUNTIME_FAKE_DIR = join(LLM_ROOT, 'runtime-fake')
export const RUNTIME_FAKE_PID = join(RUNTIME_FAKE_DIR, 'server.pid')
export const RUNTIME_FAKE_LOG = join(RUNTIME_FAKE_DIR, 'server.log')
export const RUNTIME_FAKE_USAGE = join(RUNTIME_FAKE_DIR, 'usage.jsonl')

/** 当前操作系统用户的 Onebis 配置目录；测试用 STUDIO_CONFIG_DIR 隔离。 */
export function userConfigDir(env = process.env, home = os.homedir()) {
  const override = env.STUDIO_CONFIG_DIR?.trim()
  if (override) return resolve(override.replace(/^~(?=$|[/\\])/, home))
  if (process.platform === 'darwin') return join(home, 'Library', 'Application Support', 'Onebis')
  if (process.platform === 'win32') return join(env.APPDATA?.trim() || join(home, 'AppData', 'Roaming'), 'Onebis')
  return join(env.XDG_CONFIG_HOME?.trim() || join(home, '.config'), 'onebis')
}

export const LLM_SETTINGS_FILE = join(userConfigDir(), 'llm.json')

export function resolvePlugin(id) {
  return PLUGINS.find((row) => row.id === id) ?? null
}

export function requirePlugin(id) {
  const found = resolvePlugin(id)
  if (!found) throw new Error('未找到指定的本机模型，请检查模型标识')
  return found
}

export function weightsDir(model) {
  return join(LLM_ROOT, 'weights', model.localDir)
}

export function pluginIdentity(model, host = CATALOG.host, port = CATALOG.port) {
  return {
    id: model.id,
    hub: model.hub,
    pluginModel: weightsDir(model),
    quant: model.quant,
    diskGb: model.diskGb,
    host,
    port,
  }
}

export function pluginChoices() {
  return PLUGINS.map((model) => ({
    id: model.id,
    label: model.label,
    model: model.hub.split('/').at(-1) ?? model.localDir,
    quant: model.quant,
    diskGb: model.diskGb,
  }))
}

export function mlxServerArgs(model) {
  return [
    '-m',
    'mlx_lm',
    'server',
    '--model',
    weightsDir(model),
    '--host',
    CATALOG.host,
    '--port',
    String(CATALOG.port),
    '--temp',
    String(CATALOG.temperature),
    '--top-p',
    String(CATALOG.topP),
    '--top-k',
    String(CATALOG.topK),
    '--max-tokens',
    String(CATALOG.maxTokens),
    '--chat-template-args',
    JSON.stringify({ enable_thinking: CATALOG.enableThinking }),
  ]
}

export function hfEndpoint() {
  return process.env.HF_ENDPOINT || CATALOG.hfEndpoint
}

export function mlxServerEnv() {
  return {
    HF_ENDPOINT: hfEndpoint(),
    HF_HUB_OFFLINE: '1',
    TRANSFORMERS_OFFLINE: '1',
  }
}

export function weightsReadyFor(model) {
  return existsSync(join(weightsDir(model), 'config.json'))
}

export function venvReady() {
  return existsSync(VENV_PYTHON)
}

export function storedPluginId(raw) {
  if (!raw || typeof raw !== 'object') return DEFAULT_PLUGIN_ID
  const id = typeof raw.pluginId === 'string' && raw.pluginId ? raw.pluginId : DEFAULT_PLUGIN_ID
  requirePlugin(id)
  return id
}

export function readStoredPluginId(endpointFile) {
  if (!existsSync(endpointFile)) return DEFAULT_PLUGIN_ID
  return storedPluginId(JSON.parse(readFileSync(endpointFile, 'utf8')))
}

export function run(command, args, { env, cwd } = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: cwd ?? LLM_ROOT,
      env: { ...process.env, ...env },
      stdio: 'inherit',
    })
    child.on('error', reject)
    child.on('exit', (code, signal) => {
      if (signal) reject(new Error(`${command} 被 ${signal} 信号终止`))
      else if (code !== 0) reject(new Error(`${command} 已退出，退出码为 ${code}`))
      else resolve()
    })
  })
}
