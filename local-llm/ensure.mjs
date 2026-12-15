#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  LLM_ROOT,
  PLUGINS,
  REQUIREMENTS,
  VENV_DIR,
  VENV_PYTHON,
  hfEndpoint,
  requirePlugin,
  run,
  venvReady,
  weightsDir,
  weightsReadyFor,
} from './paths.mjs'

const FETCH_PY = join(dirname(fileURLToPath(import.meta.url)), 'fetch.py')

function pythonBin() {
  if (process.env.PYTHON) return process.env.PYTHON
  for (const bin of [
    'python3.12',
    'python3.13',
    'python3.11',
    '/opt/homebrew/bin/python3.12',
    '/opt/homebrew/bin/python3.13',
    'python3',
  ]) {
    try {
      const out = execFileSync(bin, ['-c', 'import sys; print("%s.%s" % (sys.version_info.major, sys.version_info.minor))'], {
        encoding: 'utf8',
      }).trim()
      const [major, minor] = out.split('.').map(Number)
      if (major > 3 || (major === 3 && minor >= 10)) return bin
    } catch {
      // try next
    }
  }
  throw new Error('需要 Python 3.10 或更高版本；可以使用 Homebrew 安装 python3.12')
}

if (process.arch !== 'arm64') {
  throw new Error('本机模型仅支持 Apple Silicon 芯片上的 MLX 运行环境')
}

await mkdir(join(LLM_ROOT, 'weights'), { recursive: true })

const python = pythonBin()
if (!venvReady()) {
  console.log(`正在使用 ${python} 创建 Python 虚拟环境`)
  await run(python, ['-m', 'venv', VENV_DIR])
}

console.log('正在安装 mlx-lm')
await run(VENV_PYTHON, ['-m', 'pip', 'install', '-U', 'pip'])
await run(VENV_PYTHON, ['-m', 'pip', 'install', '-r', REQUIREMENTS])

const force = process.argv.includes('--force')
const idIndex = process.argv.indexOf('--id')
const wanted = idIndex >= 0 ? [requirePlugin(process.argv[idIndex + 1])] : PLUGINS
const endpoint = hfEndpoint()

for (const model of wanted) {
  const dest = weightsDir(model)
  if (weightsReadyFor(model) && !force) {
    console.log(`模型权重已存在：${dest}`)
    continue
  }
  console.log(`正在从 ${endpoint} 下载 ${model.hub}，大小约 ${model.diskGb} GB`)
  await run(VENV_PYTHON, [FETCH_PY, model.hub, dest], { env: { HF_ENDPOINT: endpoint } })
  if (!weightsReadyFor(model)) {
    throw new Error(`下载完成后仍未找到 ${join(dest, 'config.json')}`)
  }
  console.log(`本机模型已准备完成：${model.hub}`)
}

console.log('启动服务请运行：npm run llm:serve')
