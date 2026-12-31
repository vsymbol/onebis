import path from 'node:path'
import { PACKAGE_ROOT, resolveContentRoot } from './config.ts'
import type { StudioLine } from './core/ship.ts'

export const STUDIO_PACKAGE_ROOT = PACKAGE_ROOT

/**
 * 内容根优先级：STUDIO_CONTENT_ROOT > 用户设置文件 > 随包示例。
 * 用户没有换过稿件目录时，默认加载 examples/。
 */
const resolved = resolveContentRoot()
const content = resolved.root
export const CONTENT_ROOT = content

/** 稿件目录（每平台独立） */
export const WECHAT_WORK = path.join(content, 'wechat')
export function channelItemsDir(channel: string): string {
  return path.join(content, channel, 'items')
}
export const ARTICLES_DIR = channelItemsDir('wechat')
const ARTICLE_FINAL_ASSETS_DIR = 'assets'
export function articleAssetsDir(id: string): string {
  return path.join(ARTICLES_DIR, id, ARTICLE_FINAL_ASSETS_DIR)
}

/** 平台资料根（只存账号资料 profile.json 与素材 assets/；平台定位、平台规则与稿件模板内置在 onebis） */
export const PLATFORMS_ROOT = path.join(content, 'platforms')

/** 每平台的资料目录。所有平台结构一致：profile.json + assets/ */
function platformDir(line: StudioLine): string {
  return path.join(PLATFORMS_ROOT, line)
}
export function platformProfileFile(line: StudioLine): string {
  return path.join(platformDir(line), 'profile.json')
}
export function platformAssetsDir(line: StudioLine): string {
  return path.join(platformDir(line), 'assets')
}

/** 抖音视频稿件 */
export const DOUYIN_FILMS_DIR = channelItemsDir('douyin')
/** 抖音和视频号共用的静帧，放在平台资料的素材目录下。 */
export const DOUYIN_FILM_STILLS_DIR = path.join(platformAssetsDir('douyin'), 'film-stills')

/** 每平台稿件根目录（items 所在） */
export const XIAOHONGSHU_NOTES_DIR = channelItemsDir('xiaohongshu')
export const X_POSTS_DIR = channelItemsDir('x')
export const ZHIHU_ARTICLES_DIR = channelItemsDir('zhihu')
export const SSPAI_ARTICLES_DIR = channelItemsDir('sspai')
export const JIKE_POSTS_DIR = channelItemsDir('jike')
