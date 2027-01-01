import { hasFigureImage, type Block } from '../../../src/core/blocks.ts'
import { uploadSspaiImage } from './http.ts'
import { blobDataUrl, rasterizeArticleImage } from './shipPng.ts'

/** 正文实际引用到的配图文件；同一文件复用一次上传。 */
export function sspaiFigureFiles(blocks: Block[]): string[] {
  const files = new Set<string>()
  for (const block of blocks) {
    if (block.type === 'figure' && hasFigureImage(block.file)) files.add(block.file)
  }
  return [...files]
}

/** 与公众号复制共用同一套圆角光栅化，再把位图发给本机服务转存到少数派 CDN。 */
export async function uploadSspaiFigure(articleId: string, file: string): Promise<string> {
  const blob = await rasterizeArticleImage(articleId, file)
  const contentType = blob.type === 'image/png' ? 'image/png' : 'image/jpeg'
  const dataUrl = await blobDataUrl(blob)
  const base = file.replace(/\.[^.]+$/, '')
  const { url } = await uploadSspaiImage({
    filename: `${base}.${contentType === 'image/png' ? 'png' : 'jpg'}`,
    contentType,
    dataBase64: dataUrl.slice(dataUrl.indexOf(',') + 1),
  })
  return url
}
