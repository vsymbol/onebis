export type LocalPlugin = {
  id: string
  label: string
  hub: string
  localDir: string
  quant: string
  diskGb: number
  [key: string]: unknown
}

export const LLM_ROOT: string
export const CATALOG: {
  defaultId: string
  host: string
  port: number
  temperature: number
  topP: number
  topK: number
  maxTokens: number
  enableThinking: boolean
  hfEndpoint: string
  note: string
  models: LocalPlugin[]
  [key: string]: unknown
}
export const PLUGINS: LocalPlugin[]
export const DEFAULT_PLUGIN_ID: string
export const VENV_DIR: string
export const VENV_PYTHON: string
export const REQUIREMENTS: string
export const RUNTIME_DIR: string
export const RUNTIME_PID: string
export const RUNTIME_LOG: string
export const RUNTIME_USAGE: string
export const RUNTIME_FAKE_DIR: string
export const RUNTIME_FAKE_PID: string
export const RUNTIME_FAKE_LOG: string
export const RUNTIME_FAKE_USAGE: string
export function userConfigDir(env?: NodeJS.ProcessEnv, home?: string): string
export const LLM_SETTINGS_FILE: string

export function resolvePlugin(id: string): LocalPlugin | null
export function requirePlugin(id: string): LocalPlugin
export function weightsDir(model: LocalPlugin): string
export function pluginIdentity(
  model: LocalPlugin,
  host?: string,
  port?: number,
): {
  id: string
  hub: string
  pluginModel: string
  quant: string
  diskGb: number
  host: string
  port: number
}
export function pluginChoices(): Array<{
  id: string
  label: string
  model: string
  quant: string
  diskGb: number
}>
export function mlxServerArgs(model: LocalPlugin): string[]
export function hfEndpoint(): string
export function mlxServerEnv(): { HF_ENDPOINT: string; HF_HUB_OFFLINE: '1'; TRANSFORMERS_OFFLINE: '1' }
export function weightsReadyFor(model: LocalPlugin): boolean
export function venvReady(): boolean
export function storedPluginId(raw: unknown): string
export function readStoredPluginId(endpointFile: string): string
export function run(
  command: string,
  args: string[],
  options?: { env?: NodeJS.ProcessEnv; cwd?: string },
): Promise<void>
