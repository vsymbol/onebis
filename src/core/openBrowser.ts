import { spawnDetached } from './spawnDetached.ts'

/** 用系统默认浏览器打开本机地址；启动器与开发服务器共用，打不开时保持静默。 */
export function openBrowser(url: string): void {
  const command = process.platform === 'darwin' ? 'open' : process.platform === 'win32' ? 'cmd' : 'xdg-open'
  const args = process.platform === 'win32' ? ['/c', 'start', '', url] : [url]
  spawnDetached(command, args)
}