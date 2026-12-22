#!/usr/bin/env node
/**
 * 仓库级 Python 解释器约定：ONEBIS_PYTHON > .venv（npm run setup:python 创建）> 系统 python3。
 * 作为执行器运行：node scripts/python.mjs <脚本> [...参数]（供 icons:desktop 等 npm 脚本使用）。
 */
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
export const VENV_DIR = join(ROOT, '.venv')
export const VENV_PYTHON = process.platform === 'win32' ? join(VENV_DIR, 'Scripts', 'python.exe') : join(VENV_DIR, 'bin', 'python')

export function resolvePython() {
  if (process.env.ONEBIS_PYTHON) return process.env.ONEBIS_PYTHON
  return existsSync(VENV_PYTHON) ? VENV_PYTHON : 'python3'
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const result = spawnSync(resolvePython(), process.argv.slice(2), { cwd: ROOT, stdio: 'inherit' })
  if (result.error) throw result.error
  process.exit(result.status ?? 1)
}