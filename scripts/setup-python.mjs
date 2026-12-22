#!/usr/bin/env node
/**
 * 创建仓库根目录的 .venv 并安装 requirements-dev.txt；已就绪时直接跳过。
 * 运行：npm run setup:python（npm test 的 pretest 与 CI 走同一条命令）。
 */
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { ROOT, VENV_DIR, VENV_PYTHON } from './python.mjs'

const REQUIREMENTS = join(ROOT, 'requirements-dev.txt')
const PILLOW_VERSION = readFileSync(REQUIREMENTS, 'utf8').match(/^pillow==([\d.]+)/im)?.[1]

function run(command, args) {
  const result = spawnSync(command, args, { cwd: ROOT, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status ?? 1)
}

function pillowReady() {
  if (!PILLOW_VERSION || !existsSync(VENV_PYTHON)) return false
  const check = spawnSync(VENV_PYTHON, ['-c', `import PIL; raise SystemExit(PIL.__version__ != "${PILLOW_VERSION}")`], { stdio: 'ignore' })
  return check.status === 0
}

function basePython() {
  const candidates = process.env.PYTHON
    ? [process.env.PYTHON]
    : ['python3.12', 'python3.13', 'python3.11', '/opt/homebrew/bin/python3.12', '/opt/homebrew/bin/python3.13', 'python3']
  for (const bin of candidates) {
    const probe = spawnSync(bin, ['-c', 'import sys; raise SystemExit(sys.version_info < (3, 9))'], { stdio: 'ignore' })
    if (probe.status === 0) return bin
  }
  throw new Error('需要 Python 3.9 或更高版本（Pillow 11.3 的运行要求）')
}

if (!pillowReady()) {
  if (!existsSync(VENV_PYTHON)) {
    run(basePython(), ['-m', 'venv', VENV_DIR])
  }
  run(VENV_PYTHON, ['-m', 'pip', 'install', '--disable-pip-version-check', '-r', REQUIREMENTS])
  if (!pillowReady()) throw new Error(`Pillow ${PILLOW_VERSION} 安装后仍不可用`)
}

console.log(`Python 环境就绪（Pillow ${PILLOW_VERSION}）：${VENV_PYTHON}`)