/** 图片稿、视频稿的共用底。平台只带限额和入口，编辑器、字段和素材设定不另做一套。 */

export const IMAGE_LINES = ['xiaohongshu', 'wechat-pic'] as const
export type ImageLine = (typeof IMAGE_LINES)[number]

export const VIDEO_LINES = ['douyin', 'wechat-channels'] as const
export type VideoLine = (typeof VIDEO_LINES)[number]

export function isImageLine(line: string): line is ImageLine {
  return (IMAGE_LINES as readonly string[]).includes(line)
}

export function isVideoLine(line: string): line is VideoLine {
  return (VIDEO_LINES as readonly string[]).includes(line)
}

/** 长文产线的正文都是结构块。这个判断不读文件，网页可以直接用。 */
export const BLOCK_LINES = ['zhihu', 'sspai', 'v2ex', 'juejin', 'appinn'] as const
export type BlockLine = (typeof BLOCK_LINES)[number]

export function isBlockLine(line: string): line is BlockLine {
  return (BLOCK_LINES as readonly string[]).includes(line)
}

export type ImageLimits = {
  titleMax: number
  bodyMax: number
  imagesMax: number
  topicsMax: number
  topicMax: number
}

/** 图片稿都是 3:4。小红书带话题；公众号贴图不带。张数和正文字数两边相同。 */
export const IMAGE_LIMITS = {
  xiaohongshu: { titleMax: 20, bodyMax: 1000, imagesMax: 9, topicsMax: 5, topicMax: 20 },
  'wechat-pic': { titleMax: 64, bodyMax: 1000, imagesMax: 9, topicsMax: 0, topicMax: 0 },
} as const satisfies Record<ImageLine, ImageLimits>

/** 视频稿的发布说明。口播脚本是另一个字段。 */
export const VIDEO_CAPTION_MAX = 1000

export function imageLimits(line: ImageLine): ImageLimits {
  return IMAGE_LIMITS[line]
}
