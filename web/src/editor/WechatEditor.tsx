import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import type { Stage } from '../../../src/core/status.ts'
import type { ArticleDetail, ArticleDoc, ArticlePatch } from '../lib/http.ts'
import { apiText } from '../../../src/locale/apiCopy.ts'
import { getLocale, useCopy } from '../lib/locale.tsx'
import { DIGEST_MAX } from '../../../src/core/digestLimit.ts'
import { HEAD_COVER, HEAD_DIGEST, HEAD_TITLE } from '../../../src/core/preview.ts'
import { articleTextLength, renderStudioBlocks } from '../../../src/core/blocks.ts'
import type { ImagePixelSize } from '../../../src/core/imageSize.ts'
import { ArticleBodyFields, BodyCard, Field } from '../pages/ArticleBodyFields'
import { LlmFieldWrite } from '../components/LlmFieldWrite.tsx'
import { CopyButton } from '../components/CopyButton.tsx'
import { isOverlayBlur } from '../components/LeaveDirty.tsx'
import { ImageLightbox, ZoomImg } from '../components/ImageLightbox.tsx'
import { ShipPanel } from '../components/ShipPanel.tsx'
import { copyPng } from '../lib/shipPng.ts'
import { ReaderPreview } from './ReaderPreview.tsx'
import { MarkedField } from './MarkedField.tsx'
import { useArticleEditor } from './useArticleEditor.ts'
import { DeskPanes } from '../desk/DeskPanes.tsx'
import { deskPaneProps, type ChannelFrame } from '../desk/useChannelDesk.tsx'
import { DocHeader } from '../desk/DocHeader.tsx'
import { DocOutline } from '../desk/DocOutline.tsx'
import { blockOutline, FIELD_ANCHOR } from '../desk/outline.ts'
import { useDeskCommands } from '../desk/useDeskCommands.ts'
import { useDocOutlineSpy } from '../desk/useDocOutline.ts'
import { statusLabel } from '../lib/labels.ts'
import { DocTrail } from './DocTrail.tsx'
import { ManuscriptStatus, textStatus } from '../components/ManuscriptStatus.tsx'

export function WechatEditor({
  article,
  busy,
  previewOpen,
  onTogglePreview,
  onPatch,
  onStage,
  onReload,
  renderList,
  frame,
}: {
  article: ArticleDetail
  busy: boolean
  previewOpen: boolean
  onTogglePreview: () => void
  onPatch: (patch: ArticlePatch) => Promise<ArticleDoc>
  onStage: (stage: Stage, expectedRevision: string) => Promise<ArticleDoc>
  onReload?: () => Promise<ArticleDetail | null>
  renderList: (outline?: ReactNode) => ReactNode
  frame: ChannelFrame
}) {
  const copy = useCopy()
  const {
    locked,
    title,
    digest,
    sourceUrl,
    applySourceUrl,
    titleBusy,
    setTitleBusy,
    digestBusy,
    setDigestBusy,
    draft,
    flash,
    focus,
    zoomSrc,
    setZoomSrc,
    previewRef,
    editRef,
    bodyApiRef,
    scrollSaveKey,
    titleRef,
    digestRef,
    savedRef,
    editScrollRef,
    canUndo,
    canRedo,
    coverSrc,
    file,
    saving,
    savedAt,
    note,
    applyDoc,
    applyDraft,
    applyUndo,
    applyRedo,
    updateTitle,
    seek,
    reveal,
    pickFromPreview,
    saveBody,
    remote,
    acceptRemote,
    keepMine,
    saveMeta,
    applyStage,
    saveNow,
    retry,
    generated,
    noteGenerated,
    copyFigure,
    copyFullArticle,
    dirty,
    articleReady,
    copyBlocked,
    revisions,
  } = useArticleEditor({ article, busy, onPatch, onReload })

  const [currentSection, setCurrentSection] = useState('')
  // 换稿不重建组件，目录高亮跟着稿件重置。
  useEffect(() => setCurrentSection(''), [article.id])

  const write = useMemo(() => ({ stage: statusLabel(article.stage) }), [article.stage])
  const imageSizes = useMemo(() => {
    const sizes: Record<string, ImagePixelSize> = {}
    for (const figure of article.figures) {
      if (figure.width && figure.height) sizes[figure.file] = { width: figure.width, height: figure.height }
    }
    if (article.cover?.width && article.cover.height) {
      sizes[article.cover.art] = { width: article.cover.width, height: article.cover.height }
    }
    return sizes
  }, [article.cover, article.figures])
  // 预览收起时它是隐藏子树，正文 HTML 留到打开预览再拼，换稿这一步不为看不见的栏位花时间。
  // 预览是次要栏位：正文 HTML 的拼接和挂载放到首帧之后，换稿首帧先交给标题与正文。
  const [previewSource, setPreviewSource] = useState(() => ({ draft, id: article.id }))
  useEffect(() => {
    let timer = 0
    const frame = requestAnimationFrame(() => {
      timer = window.setTimeout(() => {
        setPreviewSource((prev) => (prev.draft === draft && prev.id === article.id ? prev : { draft, id: article.id }))
      }, 0)
    })
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
    }
  }, [draft, article.id])
  const bodyHtml = useMemo(
    () =>
      previewOpen
        ? renderStudioBlocks(
            previewSource.draft,
            previewSource.id,
            {
              copy: copy.codeChrome.copy,
              copyCode: copy.codeChrome.copyCode,
              expand: copy.codeChrome.expand,
              code: copy.layout.code,
            },
            imageSizes,
          )
        : '',
    [
      previewOpen,
      previewSource,
      copy.codeChrome.copy,
      copy.codeChrome.copyCode,
      copy.codeChrome.expand,
      copy.layout.code,
      imageSizes,
    ],
  )
  const outline = useMemo(
    () => blockOutline(draft, copy, { digest: true, cover: true, ship: true }),
    [draft, copy],
  )
  const charCount = useMemo(() => articleTextLength(draft), [draft])
  const commitBody = useCallback((anchor: string) => void saveBody(anchor), [saveBody])
  const changeStage = useCallback(
    (stage: Stage) => {
      if (stage === article.stage) return
      void applyStage(stage, onStage)
    },
    [article.stage, applyStage, onStage],
  )
  useDocOutlineSpy({ sections: outline, scrollRef: editScrollRef, focus, onChange: setCurrentSection })
  useDeskCommands({
    copy: copyFullArticle,
    approve: () => changeStage('review'),
    preview: onTogglePreview,
    versions: revisions.toggle,
  })

  const copyArticle = (
    <CopyButton
      variant="primary"
      size="md"
      disabled={!articleReady}
      idle={copy.wechat.copyFull}
      tip={copyBlocked}
      onCopy={copyFullArticle}
    />
  )

  return (
    <>
      <DeskPanes
        {...deskPaneProps(
          frame,
          renderList(
            <DocOutline
              label={copy.toc}
              sections={outline}
              current={currentSection}
              onPick={reveal}
            />,
          ),
        )}
        previewOpen={previewOpen}
        onTogglePreview={onTogglePreview}
        preview={
          <ReaderPreview
            title={title}
            digest={digest}
            sourceUrl={sourceUrl}
            coverUrl={coverSrc}
            coverWidth={article.cover?.width}
            coverHeight={article.cover?.height}
            bodyHtml={bodyHtml}
            publishedAt={article.publishedAt}
            paneRef={previewRef}
            focus={focus}
            flash={flash}
            onZoom={setZoomSrc}
            onPick={pickFromPreview}
          />
        }
      >
        <div className="pane-doc pane-doc-ship" ref={editRef}>
          <DocHeader
            extra={copyArticle}
            status={<ManuscriptStatus segments={textStatus(copy, charCount)} />}
            file={file}
            saving={saving}
            savedAt={savedAt}
            conflict={Boolean(remote)}
            remote={remote}
            local={{ title, digest, blocks: draft }}
            onLoadRemote={acceptRemote}
            onKeepMine={keepMine}
            note={note}
            onRetry={retry}
            onSaveNow={() => void saveNow()}
            history={{
              canUndo,
              canRedo,
              onUndo: applyUndo,
              onRedo: applyRedo,
              disabled: locked,
            }}
            revisions={revisions}
            readiness={article.readiness}
            readinessLabel={copy.rail.wechat}
            unsaved={dirty}
            blocks={draft}
            onJump={reveal}
            stage={{
              value: article.stage,
              disabled: locked,
              onChange: changeStage,
              publishedAt: article.publishedAt,
              behind: article.publishedBehind,
            }}
            piece={{ line: 'wechat', id: article.id, title, api: '/api/articles', listPath: '/wechat' }}
            previewOpen={previewOpen}
            onTogglePreview={onTogglePreview}
          >
            <div className="ship-scroll" ref={editScrollRef}>
            {article.watermark ? <p className="watermark">{copy.wechat.notReference}</p> : null}
            <div className="body-edit">
              <BodyCard name={copy.field.title} tone="head" lockReason={copy.headLock.title}>
                <Field
                  onIssueJump={() => reveal(HEAD_TITLE)}
                  tools={
                    <LlmFieldWrite
                      articleId={article.id}
                      stage={statusLabel(article.stage)}
                      field="标题"
                      preferenceKey="head.title"
                      value={title}
                      neighbors={digest.trim() ? { after: digest } : undefined}
                      disabled={locked}
                      onAccept={(text) => {
                        applyDoc({ title: text, focus: HEAD_TITLE })
                        noteGenerated(text)
                        const next = text.trim()
                        if (next && next !== savedRef.current.title) void saveNow()
                      }}
                      onBusy={setTitleBusy}
                    />
                  }
                >
                  <MarkedField
                    generated={generated}
                    className="ship-input ship-title body-grow"
                    aria-label={copy.field.title}
                    rows={1}
                    value={title}
                    disabled={locked || titleBusy}
                    data-edit={HEAD_TITLE}
                    onFocus={() => seek(HEAD_TITLE)}
                    onKeyDown={(e) => {
                      if (e.nativeEvent.isComposing || e.key === 'Process') return
                      if (e.key === 'Enter') e.preventDefault()
                    }}
                    onChange={(e) => applyDoc({ title: e.target.value.replaceAll('\n', ''), focus: HEAD_TITLE })}
                    onBlur={(e) => {
                      if (isOverlayBlur(e)) return
                      const next = titleRef.current.trim()
                      if (!next) {
                        updateTitle(savedRef.current.title)
                        return
                      }
                      if (next !== titleRef.current) applyDoc({ title: next, focus: HEAD_TITLE })
                      if (next === savedRef.current.title) return
                      void saveNow()
                    }}
                  />
                </Field>
              </BodyCard>
              <BodyCard name={copy.field.digest} tone="head" lockReason={copy.headLock.digest}>
                <Field
                  onIssueJump={() => reveal(HEAD_DIGEST)}
                  tools={
                    <LlmFieldWrite
                      articleId={article.id}
                      stage={statusLabel(article.stage)}
                      field="摘要"
                      preferenceKey="head.digest"
                      value={digest}
                      neighbors={title.trim() ? { before: title } : undefined}
                      disabled={locked}
                      onAccept={(text) => {
                        applyDoc({ digest: text, focus: HEAD_DIGEST })
                        noteGenerated(text)
                        if (text !== savedRef.current.digest) void saveNow()
                      }}
                      onBusy={setDigestBusy}
                    />
                  }
                >
                  <MarkedField
                    generated={generated}
                    className="ship-input body-grow"
                    aria-label={copy.field.digest}
                    rows={1}
                    maxLength={DIGEST_MAX}
                    value={digest}
                    disabled={locked || digestBusy}
                    data-edit={HEAD_DIGEST}
                    onFocus={() => seek(HEAD_DIGEST)}
                    onChange={(e) => applyDoc({ digest: e.target.value, focus: HEAD_DIGEST })}
                    onBlur={(e) => {
                      if (isOverlayBlur(e)) return
                      if (digestRef.current === savedRef.current.digest) return
                      void saveNow()
                    }}
                  />
                </Field>
              </BodyCard>
              <BodyCard name={copy.platformField.label.sourceUrl} tone="gray">
                <Field>
                  <div data-edit="head.sourceUrl">
                    <input
                      className="ship-input"
                      aria-label={copy.platformField.label.sourceUrl}
                      type="url"
                      value={sourceUrl}
                      placeholder={copy.platformField.placeholder.sourceUrl}
                      onChange={(event) => applySourceUrl(event.target.value)}
                      onBlur={() => void saveNow()}
                    />
                  </div>
                </Field>
              </BodyCard>
              <CopyFigure
                src={coverSrc}
                busy={busy}
                width={article.cover?.width}
                height={article.cover?.height}
                onZoom={setZoomSrc}
                onSeek={() => seek(HEAD_COVER)}
                onCopy={() => copyCoverFile(coverSrc)}
              />
              <ArticleBodyFields
                articleId={article.id}
                blocks={draft}
                locked={locked}
                copyEnabled={articleReady}
                write={write}
                onChange={applyDraft}
                onSeek={seek}
                onZoom={setZoomSrc}
                onCopyImage={copyFigure}
                onCommit={commitBody}
                onJump={reveal}
                savedAnchor={flash.anchor}
                imageSizes={imageSizes}
                generated={generated}
                onGenerated={noteGenerated}
                scrollRef={editScrollRef}
                bodyApiRef={bodyApiRef}
                scrollSaveKey={scrollSaveKey}
              />
              <div data-edit={FIELD_ANCHOR.ship}>
                <ShipPanel line="wechat" meta={article} saving={locked} onSave={(patch, field) => void saveMeta(patch, field)} />
              </div>
              <DocTrail api="/api/articles" id={article.id} channel="wechat" artifacts={article.artifacts} />
            </div>
            </div>
          </DocHeader>
        </div>
      </DeskPanes>
      {zoomSrc ? <ImageLightbox src={zoomSrc} onClose={() => setZoomSrc('')} /> : null}
    </>
  )
}

async function copyCoverFile(src: string): Promise<'copied'> {
  await copyPng(
    fetch(src).then(async (res) => {
      if (!res.ok) throw new Error(apiText(getLocale(), 'coverNotReady'))
      return res.blob()
    }),
  )
  return 'copied'
}

function CopyFigure({
  src,
  busy,
  width,
  height,
  onZoom,
  onSeek,
  onCopy,
}: {
  src: string
  busy: boolean
  width?: number
  height?: number
  onZoom: (src: string) => void
  onSeek: () => void
  onCopy: () => Promise<'copied' | 'downloaded'>
}) {
  const copy = useCopy()
  return (
    <BodyCard
      name={copy.field.cover}
      tone="figure"
      lockReason={copy.headLock.cover}
      copy={{ disabled: busy, onCopy }}
    >
      <Field>
        {src ? (
          <ZoomImg
            className="ship-figure"
            src={src}
            data-edit={HEAD_COVER}
            tabIndex={0}
            fetchPriority="high"
            decoding="async"
            width={width}
            height={height}
            onZoom={onZoom}
            onClick={onSeek}
            onFocus={onSeek}
          />
        ) : (
          <p className="ship-figure" data-edit={HEAD_COVER}>
            {copy.coverEmpty}
          </p>
        )}
      </Field>
    </BodyCard>
  )
}
