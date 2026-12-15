import { existsSync, readFileSync, rmSync } from 'node:fs'
import { e2eContentStamp } from './contentRootPath.ts'

export default function globalTeardown() {
  const stamp = e2eContentStamp()
  if (!existsSync(stamp)) return
  const root = readFileSync(stamp, 'utf8').split('\n')[0]?.trim()
  if (root) rmSync(root, { recursive: true, force: true })
  rmSync(stamp, { force: true })
}
