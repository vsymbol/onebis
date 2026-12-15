#!/usr/bin/env node
import {
  CATALOG,
  LLM_SETTINGS_FILE,
  VENV_PYTHON,
  hfEndpoint,
  mlxServerArgs,
  mlxServerEnv,
  requirePlugin,
  readStoredPluginId,
  run,
  venvReady,
  weightsReadyFor,
} from './paths.mjs'

const plugin = requirePlugin(readStoredPluginId(LLM_SETTINGS_FILE))
if (!venvReady() || !weightsReadyFor(plugin)) {
  throw new Error('模型环境或权重尚未准备好，请先运行 npm run llm:ensure')
}

console.log(`本机写作服务地址：http://${CATALOG.host}:${CATALOG.port}/v1`)
console.log(`当前模型：${plugin.hub}`)
console.log(`模型权重从本机目录读取，不访问 ${hfEndpoint()}`)
await run(VENV_PYTHON, mlxServerArgs(plugin), { env: mlxServerEnv() })
