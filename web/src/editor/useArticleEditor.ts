import { useCallback, useEffect, useState } from 'react'
import { exportBlockMessage, exportHold } from '../../../src/core/exportHold.ts'
import { apiText } from '../../../src/locale/apiCopy.ts'
import type { ArticleDetail, ArticleDoc, ArticlePatch } from '../lib/http.ts'
import { getLocale } from '../lib/locale.tsx'
import { embedArticleImages } from '../../../src/core/blocks.ts'
import { studioScrollKey, useStudioScrollRestoration } from '../lib/scrollRestoration.ts'
import { blobDataUrl, copyHtml, copyPng, downloadBlob, pngName, rasterizeArticleImage } from '../lib/shipPng.ts'
import { noteCopied } from '../lib/events.tsx'
import { useDocEditor, type DocPatch } from './useDocEditor.ts'

function htmlText(html: string): string {
  const box = document.createElement('div')
  box.innerHTML = html
  return box.innerText
}

async function copyImage(source: Blob | Promise<Blob>, filename: string): Promise<'copied' | 'downloaded'> {
  try {
    await copyPng(source)
    return 'copied'
  } catch {
    downloadBlob(await source, filename)
    return 'downloaded'
  }
}

/** 公众号编辑器的产线壳：封面、复制时的配图栅格化和嵌图复制留在这层，编辑核心在 useDocEditor。 */
export function useArticleEditor({
  article,
  busy,
  onPatch,
  onReload,
}: {
  article: ArticleDetail
  busy: boolean
  onPatch: (patch: ArticlePatch) => Promise<ArticleDoc>
  onReload?: () => Promise<ArticleDetail | null>
}) {
  const locked = busy || article.watermark
  const doc = useDocEditor({
    doc: article,
    docKey: `wechat:${article.id}`,
    locked,
    onPatch: async (patch: DocPatch, expectedRevision: string) => {
      return onPatch({ ...patch, expectedRevision })
    },
    onReload: onReload
      ? async () => {
          const next = await onReload()
          return next && next.kind === 'article' ? next : null
        }
      : undefined,
  })
  const reveal = doc.reveal
  const pickFromPreview = doc.pickFromPreview

  const [titleBusy, setTitleBusy] = useState(false)
  const [digestBusy, setDigestBusy] = useState(false)
  const [zoomSrc, setZoomSrc] = useState('')
  // 换稿不重建组件，配图放大层跟着稿件关闭。
  useEffect(() => setZoomSrc(''), [article.id])
  const editScrollRef = useStudioScrollRestoration(studioScrollKey('wechat-article', article.id), {
    restore: false,
  })
  const scrollSaveKey = studioScrollKey('wechat-article', article.id)
  const coverArt = article.cover?.art ?? ''
  const coverSrc = coverArt
    ? `/wechat-article-images/${encodeURIComponent(article.id)}/${encodeURIComponent(coverArt)}`
    : ''
  const file = article.file

  const articleReady = !busy && !doc.saving && !doc.dirty && article.readiness.exportReady
  const locale = getLocale()
  const copyBlocked = exportHold(article.readiness)
    ? ''
    : busy
      ? apiText(locale, 'openingArticle')
      : doc.saving || doc.dirty
        ? apiText(locale, 'saveBeforeCopy')
        : ''

  // 传给正文块的引用保持稳定，换筛选等重渲染不牵动两百多块正文。
  const copyFigure = useCallback(
    (fileName: string) => copyImage(rasterizeArticleImage(article.id, fileName), pngName(fileName)),
    [article.id],
  )

  async function copyFullArticle() {
    if (!articleReady) {
      throw new Error(
        article.readiness.exportReady ? copyBlocked : exportBlockMessage(article.readiness, getLocale()),
      )
    }
    const text = htmlText(article.html)
    let packFailed = false
    const htmlBlob = (async () => {
      try {
        const images = await Promise.all(
          article.figures.map(async (fig) => ({
            file: fig.file,
            dataUrl: await blobDataUrl(await rasterizeArticleImage(article.id, fig.file)),
          })),
        )
        return new Blob([embedArticleImages(article.html, images, article.id)], { type: 'text/html' })
      } catch (err) {
        packFailed = true
        throw err
      }
    })()
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'text/html': htmlBlob,
          'text/plain': new Blob([text], { type: 'text/plain' }),
        }),
      ])
    } catch (err) {
      if (packFailed) {
        throw err instanceof Error ? err : new Error(apiText(getLocale(), 'figuresNotReady'))
      }
      await copyHtml(article.pasteHtml, htmlText(article.pasteHtml))
    }
    noteCopied('wechat', article.id)
  }

  return {
    locked,
    title: doc.title,
    digest: doc.digest,
    sourceUrl: doc.sourceUrl,
    applySourceUrl: (next: string) => doc.applyDoc({ sourceUrl: next, focus: 'head.sourceUrl' }),
    titleBusy,
    setTitleBusy,
    digestBusy,
    setDigestBusy,
    draft: doc.draft,
    flash: doc.flash,
    focus: doc.focus,
    zoomSrc,
    setZoomSrc,
    previewRef: doc.previewRef,
    editRef: doc.editRef,
    bodyApiRef: doc.bodyApiRef,
    scrollSaveKey,
    titleRef: doc.titleRef,
    digestRef: doc.digestRef,
    savedRef: doc.savedRef,
    editScrollRef,
    canUndo: doc.canUndo,
    canRedo: doc.canRedo,
    coverArt,
    coverSrc,
    file,
    saving: doc.saving,
    savedAt: doc.savedAt,
    note: doc.note,
    applyDoc: doc.applyDoc,
    applyDraft: doc.applyDraft,
    applyUndo: doc.applyUndo,
    applyRedo: doc.applyRedo,
    updateTitle: doc.updateTitle,
    seek: doc.seek,
    reveal,
    pickFromPreview,
    saveBody: doc.saveBody,
    remote: doc.remote,
    acceptRemote: doc.acceptRemote,
    keepMine: doc.keepMine,
    saveMeta: doc.saveMeta,
    applyStage: doc.applyStage,
    saveNow: doc.saveNow,
    retry: doc.retry,
    generated: doc.generated,
    noteGenerated: doc.noteGenerated,
    copyFigure,
    copyFullArticle,
    dirty: doc.dirty,
    articleReady,
    copyBlocked,
    revisions: doc.revisions,
  }
}
