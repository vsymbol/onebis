import { lstatSync, mkdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { CONTENT_ROOT } from '../paths.ts'
import { VIDEO_LINES } from './kindBase.ts'
import { OUTBOX_LINES } from './outboxRoutes.ts'

const CHANNELS = new Set<string>(['wechat', ...OUTBOX_LINES, ...VIDEO_LINES])

export const MAX_VIDEO_BYTES = 2 * 1024 ** 3

export type MediaContentRoot = {
  /** 测试可直接传入临时内容根；桌面服务省略此参数时使用 paths.ts 的内容根。 */
  contentRoot?: string
}

export type ResolvedMediaAsset = {
  abs: string
  assetsDir: string
  file: string
  path: string
  size: number
}

export class MediaAssetError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.name = 'MediaAssetError'
    this.status = status
  }
}

function rootOf(options: MediaContentRoot): string {
  return path.resolve(options.contentRoot ?? CONTENT_ROOT)
}

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === 'ENOENT'
}

function lstatExisting(abs: string) {
  try {
    return lstatSync(abs)
  } catch (error) {
    if (isMissing(error)) return null
    throw error
  }
}

function checkDirectory(abs: string): void {
  const info = lstatExisting(abs)
  if (!info) throw new MediaAssetError(404, '未找到这篇稿件')
  if (info.isSymbolicLink()) throw new MediaAssetError(400, '稿件目录不能使用符号链接')
  if (!info.isDirectory()) throw new MediaAssetError(404, '未找到这篇稿件')
}

function checkRegularFile(abs: string, missingMessage: string): void {
  const info = lstatExisting(abs)
  if (!info) throw new MediaAssetError(404, missingMessage)
  if (info.isSymbolicLink()) throw new MediaAssetError(400, '配图和视频文件不能使用符号链接')
  if (!info.isFile()) throw new MediaAssetError(400, '素材路径没有指向普通文件')
}

export { isSafeAssetFileName, isImageAssetFileName, isCoverAssetFileName, isVideoAssetFileName } from './assetNames.ts'
import { isSafeAssetFileName } from './assetNames.ts'

function assertChannelAndId(channel: string, id: string): void {
  if (!CHANNELS.has(channel) || !/^[\w.-]+$/.test(id) || id === '.' || id === '..') {
    throw new MediaAssetError(400, '平台或稿件编号无效')
  }
}

function resolveItemDir(channel: string, id: string, root: string): string {
  assertChannelAndId(channel, id)
  const itemDir = path.resolve(root, channel, 'items', id)
  const relative = path.relative(root, itemDir)
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new MediaAssetError(400, '稿件路径无效')
  }

  // 内容根可以是系统临时目录中的软链接；从它下面的渠道目录开始逐段检查。
  checkDirectory(path.join(root, channel))
  checkDirectory(path.join(root, channel, 'items'))
  checkDirectory(itemDir)

  const contentFile = path.join(itemDir, 'content.json')
  checkRegularFile(contentFile, '未找到稿件正文文件')
  checkRegularFile(path.join(itemDir, 'item.json'), '未找到稿件记录文件')

  try {
    const content = JSON.parse(readFileSync(contentFile, 'utf8')) as { id?: unknown }
    if (!content || typeof content !== 'object' || content.id !== id) {
      throw new Error('id mismatch')
    }
  } catch {
    throw new MediaAssetError(404, '未找到这篇稿件')
  }
  return itemDir
}

function resolveAssetsDir(itemDir: string, create: boolean): string {
  const assetsDir = path.join(itemDir, 'assets')
  const info = lstatExisting(assetsDir)
  if (!info) {
    if (!create) throw new MediaAssetError(404, '未找到配图或视频文件')
    mkdirSync(assetsDir)
    return assetsDir
  }
  if (info.isSymbolicLink()) throw new MediaAssetError(400, '素材目录不能使用符号链接')
  if (!info.isDirectory()) throw new MediaAssetError(400, '素材路径没有指向目录')
  return assetsDir
}

function contentRelativePath(root: string, abs: string): string {
  const relative = path.relative(root, abs)
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) {
    throw new MediaAssetError(400, '素材路径超出内容目录')
  }
  return relative.split(path.sep).join('/')
}

/** 只读已有素材，不要求正文仍然可解析；用于图片和视频字节路由。 */
export function resolveExistingMediaAsset(
  channel: string,
  id: string,
  file: string,
  options: MediaContentRoot = {},
): ResolvedMediaAsset | null {
  if (!isSafeAssetFileName(file)) return null
  const root = rootOf(options)
  if (!CHANNELS.has(channel) || !/^[\w.-]+$/.test(id) || id === '.' || id === '..') return null
  const parts = [channel, 'items', id, 'assets']
  let current = root
  for (const part of parts) {
    current = path.join(current, part)
    const info = lstatExisting(current)
    if (!info || info.isSymbolicLink() || !info.isDirectory()) return null
  }
  const abs = path.join(current, file)
  const info = lstatExisting(abs)
  if (!info || info.isSymbolicLink() || !info.isFile()) return null
  return {
    abs,
    assetsDir: current,
    file,
    path: contentRelativePath(root, abs),
    size: info.size,
  }
}

/** 找到真实稿件内的普通素材文件；读取前不创建目录。 */
export function resolveMediaAsset(
  channel: string,
  id: string,
  file: string,
  options: MediaContentRoot = {},
): ResolvedMediaAsset {
  if (!isSafeAssetFileName(file)) throw new MediaAssetError(400, '素材文件名无效')
  const root = rootOf(options)
  const itemDir = resolveItemDir(channel, id, root)
  const assetsDir = resolveAssetsDir(itemDir, false)
  const abs = path.resolve(assetsDir, file)
  const relativeToAssets = path.relative(assetsDir, abs)
  if (!relativeToAssets || relativeToAssets.startsWith('..') || path.isAbsolute(relativeToAssets)) {
    throw new MediaAssetError(400, '素材文件名无效')
  }
  checkRegularFile(abs, '未找到配图或视频文件')
  const info = lstatSync(abs)
  return {
    abs,
    assetsDir,
    file,
    path: contentRelativePath(root, abs),
    size: info.size,
  }
}

/** 校验上传目标。已经存在的普通文件可以原子替换，软链接和目录不能作为目标。 */
export function prepareMediaUpload(
  channel: string,
  id: string,
  file: string,
  options: MediaContentRoot = {},
): ResolvedMediaAsset {
  if (!isSafeAssetFileName(file)) throw new MediaAssetError(400, '素材文件名无效')
  const root = rootOf(options)
  const itemDir = resolveItemDir(channel, id, root)
  const assetsDir = resolveAssetsDir(itemDir, true)
  const abs = path.resolve(assetsDir, file)
  const relativeToAssets = path.relative(assetsDir, abs)
  if (!relativeToAssets || relativeToAssets.startsWith('..') || path.isAbsolute(relativeToAssets)) {
    throw new MediaAssetError(400, '素材文件名无效')
  }

  const existing = lstatExisting(abs)
  if (existing?.isSymbolicLink()) throw new MediaAssetError(400, '不能替换符号链接文件')
  if (existing && !existing.isFile()) throw new MediaAssetError(400, '上传目标不是普通文件')

  return {
    abs,
    assetsDir,
    file,
    path: contentRelativePath(root, abs),
    size: existing?.size ?? 0,
  }
}
