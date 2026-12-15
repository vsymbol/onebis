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

/** 平台资料根（含账号资料、定位、素材） */
export const PLATFORMS_ROOT = path.join(content, 'platforms')

/** 每平台的资料目录。所有平台结构一致：profile.json + positioning.md + assets/ */
function platformDir(line: StudioLine): string {
  return path.join(PLATFORMS_ROOT, line)
}
export function platformProfileFile(line: StudioLine): string {
  return path.join(platformDir(line), 'profile.json')
}
export function platformPositioningFile(line: StudioLine): string {
  return path.join(platformDir(line), 'positioning.md')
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

/**
 * 模板路径：用户可选在内容根的平台稿件目录下放自己的 模板.json。
 * 随包不再提供模板文件；文件不存在时 loadTemplates 返回空数组。
 */
export const TEMPLATE_FILES = {
  wechat: path.join(WECHAT_WORK, '模板.json'),
  xiaohongshu: path.join(content, 'xiaohongshu/模板.json'),
  'wechat-pic': path.join(content, 'xiaohongshu/模板.json'),
  x: path.join(content, 'x/模板.json'),
  weibo: path.join(content, 'social-posts/模板.json'),
  threads: path.join(content, 'social-posts/模板.json'),
  bluesky: path.join(content, 'social-posts/模板.json'),
  mastodon: path.join(content, 'social-posts/模板.json'),
  zhihu: path.join(content, 'zhihu/模板.json'),
  sspai: path.join(content, 'sspai/模板.json'),
  v2ex: path.join(content, 'v2ex/模板.json'),
  juejin: path.join(content, 'juejin/模板.json'),
  appinn: path.join(content, 'appinn/模板.json'),
  jike: path.join(content, 'jike/模板.json'),
  douyin: path.join(platformDir('douyin'), '模板.json'),
  'wechat-channels': path.join(platformDir('douyin'), '模板.json'),
} as const satisfies Record<StudioLine, string>

/** 成稿标准：用户可选放自己的 成稿标准.md，不随包提供。 */
export function platformStandardsFile(line: StudioLine): string {
  return path.join(content, line, '成稿标准.md')
}
