import { existsSync, readFileSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { execSync } from 'node:child_process'
import { RUNTIME_FAKE_PID, RUNTIME_FAKE_USAGE } from '../../local-llm/paths.mjs'

function freeListen(port: number) {
  try {
    const out = execSync(`lsof -tiTCP:${port} -sTCP:LISTEN`, { encoding: 'utf8' }).trim()
    for (const row of out.split('\n')) {
      const pid = Number(row)
      if (Number.isInteger(pid) && pid > 0) {
        try {
          process.kill(pid, 'SIGTERM')
        } catch {
          /* already gone */
        }
      }
    }
  } catch {
    /* nothing listening */
  }
}

function remove(file: string) {
  try {
    unlinkSync(file)
  } catch {
    /* none */
  }
}

export default function globalSetup() {
  if (existsSync(RUNTIME_FAKE_PID)) {
    const pid = Number(readFileSync(RUNTIME_FAKE_PID, 'utf8').trim())
    if (Number.isInteger(pid) && pid > 0) {
      try {
        process.kill(pid, 'SIGTERM')
      } catch {
        /* already gone */
      }
    }
    remove(RUNTIME_FAKE_PID)
  }
  const configDir = process.env.STUDIO_CONFIG_DIR
  if (!configDir) throw new Error('浏览器测试必须通过 STUDIO_CONFIG_DIR 隔离模型配置')
  remove(join(configDir, 'llm.json'))
  remove(RUNTIME_FAKE_USAGE)
  freeListen(18801)
}
