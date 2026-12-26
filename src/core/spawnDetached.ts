import { spawn } from 'node:child_process'

/** 启动一个不阻塞当前进程的命令；打不开时保持静默。 */
export function spawnDetached(command: string, args: string[]): void {
  const child = spawn(command, args, { stdio: 'ignore', detached: true })
  child.on('error', () => {})
  child.unref()
}