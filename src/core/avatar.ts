import { existsSync } from 'node:fs'
import path from 'node:path'
import { platformAssetsDir } from '../paths.ts'
import type { StudioLine } from './ship.ts'

/**
 * 平台头像只接受该平台素材目录根部的文件。
 * 文件不存在时按未设置头像处理。返回的 URL 形如 /platform-assets/wechat/avatar.png。
 */
export function platformAvatarUrl(line: StudioLine, file: string | null | undefined): string | undefined {
  const name = (file ?? '').trim()
  if (!name || name.includes('..')) return undefined
  if (!existsSync(path.join(platformAssetsDir(line), name))) return undefined
  return `/platform-assets/${line}/${name}`
}
