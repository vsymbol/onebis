import * as defaultFs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

export type AtomicFileSystem = Pick<typeof defaultFs, 'closeSync' | 'fsyncSync' | 'openSync' | 'renameSync' | 'rmSync' | 'statSync' | 'writeFileSync'>

/**
 * 同目录临时文件写完后再替换目标，避免进程中断留下截断的 JSON。
 * 调用方负责目录创建和写入权限校验。
 */
export function writeFileAtomic(abs: string, data: string | Buffer, mode?: number, fs: AtomicFileSystem = defaultFs): void {
  const resolved = path.resolve(abs)
  const temporary = `${resolved}.${process.pid}.${randomUUID()}.tmp`
  let fd: number | null = null
  try {
    let fileMode = mode
    if (fileMode == null) {
      try {
        fileMode = fs.statSync(resolved).mode & 0o777
      } catch {
        fileMode = 0o666
      }
    }
    fd = fs.openSync(temporary, 'wx', fileMode)
    fs.writeFileSync(fd, data)
    fs.fsyncSync(fd)
    fs.closeSync(fd)
    fd = null
    fs.renameSync(temporary, resolved)
  } catch (error) {
    if (fd != null) {
      try { fs.closeSync(fd) } catch { /* 保留原始写入错误。 */ }
    }
    fs.rmSync(temporary, { force: true })
    throw error
  }
}
