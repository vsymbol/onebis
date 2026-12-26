import { copyImageFile, pngName, rasterizeArticleImage } from './shipPng.ts'
import { mediaAssetUrl } from './http.ts'

async function fetchImage(url: string): Promise<Blob> {
  const response = await fetch(url)
  if (!response.ok) throw new Error('Image not found')
  return response.blob()
}

/** 复制稿件目录里的一张原图；浏览器不支持位图写入时退回下载。 */
export function copyMediaImage(line: string, id: string, file: string): Promise<'copied' | 'downloaded'> {
  return copyImageFile(fetchImage(mediaAssetUrl(line, id, file)), file)
}

/** 复制任意图片地址；用于公众号封面这类经专用地址读取的图片。 */
export function copyImageUrl(src: string, file: string): Promise<'copied' | 'downloaded'> {
  return copyImageFile(fetchImage(src), file)
}

/** 复制正文配图：先按导出样式栅格化为 PNG，再写入剪贴板。 */
export function copyArticleFigure(articleId: string, file: string): Promise<'copied' | 'downloaded'> {
  return copyImageFile(rasterizeArticleImage(articleId, file), pngName(file))
}