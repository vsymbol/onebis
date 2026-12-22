import { existsSync } from 'node:fs'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '..')
const venvPython = process.platform === 'win32'
  ? path.join(root, '.venv', 'Scripts', 'python.exe')
  : path.join(root, '.venv', 'bin', 'python')

/** 与 scripts/python.mjs 同一约定：ONEBIS_PYTHON > .venv > 系统 python3。 */
export const pythonCommand = process.env.ONEBIS_PYTHON || (existsSync(venvPython) ? venvPython : 'python3')