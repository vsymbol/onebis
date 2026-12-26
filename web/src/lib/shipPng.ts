import { figureCornerRadius, isBitmapFigure } from '../../../src/core/blocks.ts'
import { apiText } from '../../../src/locale/apiCopy.ts'
import { getLocale } from './locale.tsx'

export async function copyText(text: string, emptyMessage = apiText(getLocale(), 'bodyEmpty')): Promise<void> {
  if (!text.trim()) throw new Error(emptyMessage)
  await navigator.clipboard.writeText(text)
}

export async function copyHtml(html: string, text: string): Promise<void> {
  try {
    await navigator.clipboard.write([
      new ClipboardItem({
        'text/html': new Blob([html], { type: 'text/html' }),
        'text/plain': new Blob([text], { type: 'text/plain' }),
      }),
    ])
  } catch {
    await navigator.clipboard.writeText(text)
  }
}

/** 排版稿的纯文本兜底：块级标签换行，其余剥掉标签。 */
export function plainFromHtml(html: string): string {
  const box = document.createElement('div')
  box.innerHTML = html
  return box.innerText
}

export function blobDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(new Error(apiText(getLocale(), 'imageUnreadable')))
    reader.readAsDataURL(blob)
  })
}

function bitmapToPng(blob: Blob): Promise<Blob> {
  return createImageBitmap(blob).then((bitmap) => {
    try {
      const canvas = document.createElement('canvas')
      canvas.width = bitmap.width
      canvas.height = bitmap.height
      const context = canvas.getContext('2d')
      if (!context) throw new Error(apiText(getLocale(), 'canvasUnavailable'))
      context.drawImage(bitmap, 0, 0)
      return new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((out) => (out ? resolve(out) : reject(new Error(apiText(getLocale(), 'imageExportFailed')))), 'image/png')
      })
    } finally {
      bitmap.close()
    }
  })
}

// 剪贴板规范只要求图片使用 image/png。已经是 PNG 的文件原样写入，其它格式先画成 PNG。
// 写入发生在点击当次；取图放进 ClipboardItem 的 Promise，Safari 才承认这次点击。
// 剪贴板里只有这张位图。公众号编辑器读到图片地址时会把它贴成链接。
export function copyPng(source: Blob | Promise<Blob>): Promise<void> {
  if (!navigator.clipboard?.write || typeof ClipboardItem === 'undefined') {
    return Promise.reject(new Error(apiText(getLocale(), 'clipboardFailed')))
  }
  if (typeof ClipboardItem.supports === 'function' && !ClipboardItem.supports('image/png')) {
    return Promise.reject(new Error(apiText(getLocale(), 'clipboardFailed')))
  }
  const png = Promise.resolve(source).then((blob) => (blob.type === 'image/png' ? blob : bitmapToPng(blob)))
  return navigator.clipboard.write([new ClipboardItem({ 'image/png': png })])
}

export function downloadBlob(blob: Blob, filename: string): void {
  const a = document.createElement('a')
  const url = URL.createObjectURL(blob)
  a.href = url
  a.download = filename
  a.click()
  URL.revokeObjectURL(url)
}

/** 复制图片到剪贴板；浏览器不支持位图写入时退回下载，返回实际结果供界面提示。 */
export async function copyImageFile(source: Blob | Promise<Blob>, filename: string): Promise<'copied' | 'downloaded'> {
  try {
    await copyPng(source)
    return 'copied'
  } catch {
    downloadBlob(await source, filename)
    return 'downloaded'
  }
}

export function pngName(file: string): string {
  return file.replace(/\.(svg|png|jpe?g|webp|gif)$/i, '.png')
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error(apiText(getLocale(), 'imageLoadFailed')))
    img.src = src
  })
}

function canvasPng(canvas: HTMLCanvasElement): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error(apiText(getLocale(), 'pngExportFailed')))), 'image/png')
  })
}

// 位图经切边角后按透明度选格式出图：
// - 不透明（截图/照片）走有损 JPEG，避免把照片转成无损 PNG 后体积膨胀近十倍，
//   否则内联进剪贴板的 base64 会大到让真实浏览器的 navigator.clipboard.write 失败，
//   复制全文回退成只有「配图，粘贴后在此处上传」占位、插图整页丢失；
// - 含透明（讲解简笔 PNG）保留 PNG，保住透明与圆角。
function canvasBitmap(canvas: HTMLCanvasElement): Promise<Blob> {
  const ctx = canvas.getContext('2d')
  let opaque = true
  if (ctx) {
    const px = ctx.getImageData(0, 0, canvas.width, canvas.height).data
    for (let i = 3; i < px.length; i += 4) {
      if (px[i] < 255) {
        opaque = false
        break
      }
    }
  }
  if (opaque) {
    return new Promise((resolve, reject) =>
      canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error(apiText(getLocale(), 'imageExportFailed')))), 'image/jpeg', 0.9),
    )
  }
  return canvasPng(canvas)
}

function articleImageUrl(articleId: string, file: string): string {
  return `/wechat-article-images/${encodeURIComponent(articleId)}/${encodeURIComponent(file)}`
}

export async function rasterizeArticleImage(articleId: string, file: string): Promise<Blob> {
  const url = articleImageUrl(articleId, file)
  if (isBitmapFigure(file)) {
    const img = await loadImage(url)
    const canvas = document.createElement('canvas')
    canvas.width = img.naturalWidth || 720
    canvas.height = img.naturalHeight || 320
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error(apiText(getLocale(), 'canvasUnavailable'))
    ctx.drawImage(img, 0, 0)
    const r = figureCornerRadius(canvas.width, canvas.height)
    // 圆角切的是已经画上去的图案边角；四角楔形才铺正文白，不是先铺浅色垫再裁垫。
    ctx.save()
    ctx.beginPath()
    ctx.rect(0, 0, canvas.width, canvas.height)
    ctx.roundRect(0, 0, canvas.width, canvas.height, r)
    ctx.clip('evenodd')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.restore()
    return canvasBitmap(canvas)
  }
  const svg = await (await fetch(url)).text()
  const doc = new DOMParser().parseFromString(svg, 'image/svg+xml')
  const root = doc.documentElement
  const vb = (root.getAttribute('viewBox') ?? '0 0 720 320').trim().split(/[\s,]+/).map(Number)
  const w = vb[2] || 720
  const h = vb[3] || 320
  root.setAttribute('width', String(w))
  root.setAttribute('height', String(h))
  const blob = new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml;charset=utf-8' })
  const objectUrl = URL.createObjectURL(blob)
  try {
    const img = await loadImage(objectUrl)
    // 微信正文栏宽约 1080px，SVG 按视图框宽度光栅化到该上限即可，超出只是徒增体积、
    // 让内联 base64 撑大剪贴板负载（超出浏览器写入阈值后整篇复制回退成无图占位）。
    const scale = Math.max(1, Math.min(2, 1080 / w))
    const canvas = document.createElement('canvas')
    canvas.width = w * scale
    canvas.height = h * scale
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error(apiText(getLocale(), 'canvasUnavailable'))
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvasPng(canvas)
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}
