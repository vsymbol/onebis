import path from 'node:path'
import { spawnDetached } from './spawnDetached.ts'

export type RevealCommand = { command: string; args: string[] }

/** 在系统文件管理器中定位文件。macOS 和 Windows 会选中文件；Linux 只能打开所在目录。 */
export function revealCommand(abs: string, platform: NodeJS.Platform = process.platform): RevealCommand {
  if (platform === 'darwin') return { command: 'open', args: ['-R', abs] }
  if (platform === 'win32') return { command: 'explorer.exe', args: ['/select,', abs] }
  return { command: 'xdg-open', args: [path.dirname(abs)] }
}

/** 用系统文件管理器打开文件所在位置并选中；失败时保持静默。 */
export function revealFile(abs: string): void {
  const { command, args } = revealCommand(abs)
  spawnDetached(command, args)
}