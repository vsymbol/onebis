import { useCallback, useDeferredValue, useEffect, useMemo, useState, type ComponentProps, type ReactNode } from 'react'
import { Field } from '@base-ui/react/field'
import type { Stage } from '../../../src/core/status.ts'
import type { ArticleDetail, ArticleDoc, ArticlePatch } from '../lib/http.ts'
import { useCopy } from '../lib/locale.tsx'
import { DIGEST_MAX } from '../../../src/core/digestLimit.ts'
import { HEAD_COVER, HEAD_DIGEST, HEAD_TITLE } from '../../../src/core/preview.ts'
import { articleTextLength, renderStudioBlockEntries, type Block } from '../../../src/core/blocks.ts'
import type { ImagePixelSize } from '../../../src/core/imageSize.ts'
import { ArticleBodyFields, BodyCard } from '../pages/ArticleBodyFields'
import { FieldCard } from './FieldCard.tsx'
import { LlmFieldWrite } from '../components/LlmFieldWrite.tsx'
import { CopyButton } from '../components/CopyButton.tsx'
import { isOverlayBlur } from '../components/LeaveDirty.tsx'
import { ImageLightbox } from '../components/ImageLightbox.tsx'
import { COVER_ACCEPT, ImageField } from '../components/ImageField.tsx'
import { ShipPanel } from '../components/ShipPanel.tsx'
import { copyImageUrl } from '../lib/imageCopy.ts'
import { ReaderPreview } from './ReaderPreview.tsx'
import { keepId } from './previewSync.ts'
import type { PreviewBodyBlock } from './PreviewArticle.tsx'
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
    coverArt,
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
    meta,
    applyMeta,
    noteGenerated,
    copyFullArticle,
    dirty,
    articleReady,
    copyBlocked,
    revisions,
  } = useArticleEditor({ article, busy, onPatch, onReload })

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
  const charCount = useMemo(() => articleTextLength(draft), [draft])
  const commitBody = useCallback((anchor: string) => void saveBody(anchor), [saveBody])
  const changeStage = useCallback(
    (stage: Stage) => {
      if (stage === article.stage) return
      void applyStage(stage, onStage)
    },
    [article.stage, applyStage, onStage],
  )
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
            <DocOutlinePane
              articleId={article.id}
              draft={draft}
              scrollRef={editScrollRef}
              focus={focus}
              onPick={reveal}
            />,
          ),
        )}
        previewOpen={previewOpen}
        onTogglePreview={onTogglePreview}
        preview={
          <WechatPreview
            draft={draft}
            articleId={article.id}
            previewOpen={previewOpen}
            imageSizes={imageSizes}
            title={title}
            digest={digest}
            sourceUrl={sourceUrl}
            coverUrl={coverSrc}
            coverWidth={article.cover?.width}
            coverHeight={article.cover?.height}
            publishedAt={article.publishedAt}
            paneRef={previewRef}
            focus={focus}
            flash={flash}
            onPick={pickFromPreview}
          />
        }
      >
        <div className="pane-doc pane-doc-ship" ref={editRef}>
          <DocHeader
            extra={copyArticle}
            footer={<ManuscriptStatus segments={textStatus(copy, charCount)} />}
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
                <FieldCard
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
                </FieldCard>
              </BodyCard>
              <ArticleBodyFields
                line="wechat"
                articleId={article.id}
                blocks={draft}
                locked={locked}
                write={write}
                onChange={applyDraft}
                onSeek={seek}
                onZoom={setZoomSrc}
                onCommit={commitBody}
                onJump={reveal}
                savedAnchor={flash.anchor}
                focusAnchor={focus}
                imageSizes={imageSizes}
                generated={generated}
                onGenerated={noteGenerated}
                scrollRef={editScrollRef}
                bodyApiRef={bodyApiRef}
                scrollSaveKey={scrollSaveKey}
              />
              <BodyCard name={copy.field.digest} tone="head" lockReason={copy.headLock.digest}>
                <FieldCard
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
                </FieldCard>
              </BodyCard>
              <BodyCard name={copy.field.cover} tone="figure" lockReason={copy.headLock.cover}>
                <FieldCard>
                  <ImageField
                    line="wechat"
                    id={article.id}
                    value={coverArt}
                    src={coverSrc}
                    accept={COVER_ACCEPT}
                    ratio="2.35 / 1"
                    fit="cover"
                    width={article.cover?.width}
                    height={article.cover?.height}
                    fetchPriority="high"
                    dataEdit={HEAD_COVER}
                    label={copy.platformField.label.cover}
                    pickLabel={copy.platformField.uploadCover}
                    note={meta.coverNote}
                    notePrefix={`${copy.platformField.label.cover} · `}
                    busy={busy}
                    onZoom={setZoomSrc}
                    onImageSeek={() => seek(HEAD_COVER)}
                    onNoteChange={(text) => applyMeta((current) => ({ ...current, coverNote: text }))}
                    onNoteCommit={() => void saveNow()}
                    onCopy={() => copyImageUrl(coverSrc, coverArt)}
                    onUploaded={(file) => saveMeta({ cover: { art: file } }, copy.platformField.label.cover)}
                    onRemove={() => saveMeta({ cover: null }, copy.platformField.label.cover)}
                  />
                </FieldCard>
              </BodyCard>
              <div className="publish-settings publish-settings-single">
                <Field.Root className="publish-setting">
                  <Field.Label className="publish-setting-label" htmlFor={`wechat-source-${article.id}`}>
                    {copy.platformField.label.sourceUrl}
                  </Field.Label>
                  <div className="publish-setting-control">
                    <input
                      id={`wechat-source-${article.id}`}
                      className="ship-input"
                      aria-label={copy.platformField.label.sourceUrl}
                      type="url"
                      value={sourceUrl}
                      placeholder={copy.platformField.placeholder.sourceUrl}
                      data-edit="head.sourceUrl"
                      onChange={(event) => applySourceUrl(event.target.value)}
                      onBlur={() => void saveNow()}
                    />
                  </div>
                </Field.Root>
              </div>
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

function DocOutlinePane({
  articleId,
  draft,
  scrollRef,
  focus,
  onPick,
}: {
  articleId: string
  draft: Block[]
  scrollRef: React.RefObject<HTMLElement | null>
  focus: string
  onPick: (anchor: string) => void
}) {
  const copy = useCopy()
  const deferredDraft = useDeferredValue(draft)
  const sections = useMemo(
    () => blockOutline(deferredDraft, copy, { digest: true, cover: true, ship: true }),
    [deferredDraft, copy],
  )
  const [current, setCurrent] = useState('')
  // 换稿不重建组件，目录高亮跟着稿件重置。
  useEffect(() => setCurrent(''), [articleId])
  useDocOutlineSpy({ sections, scrollRef, focus, onChange: setCurrent })
  return <DocOutline label={copy.toc} sections={sections} current={current} onPick={onPick} />
}

const NO_BODY_BLOCKS: PreviewBodyBlock[] = []

function WechatPreview({
  draft,
  articleId,
  previewOpen,
  imageSizes,
  ...preview
}: {
  draft: Block[]
  articleId: string
  previewOpen: boolean
  imageSizes: Record<string, ImagePixelSize>
} & Omit<ComponentProps<typeof ReaderPreview>, 'bodyBlocks'>) {
  const copy = useCopy()
  // 预览收起时它是隐藏子树，正文 HTML 留到打开预览再拼；展开时每次正文变化都立即按块生成。
  // 逐块缓存只重算发生变化的块，PreviewArticle 只替换变化块并把未变块保留在原 DOM 位置。
  const bodyBlocks = useMemo<PreviewBodyBlock[]>(
    () =>
      previewOpen
        ? renderStudioBlockEntries(
            draft,
            articleId,
            {
              copy: copy.codeChrome.copy,
              copyCode: copy.codeChrome.copyCode,
              expand: copy.codeChrome.expand,
              code: copy.layout.code,
            },
            imageSizes,
          ).map(({ block, html }) => ({ key: keepId(block), html }))
        : NO_BODY_BLOCKS,
    [
      previewOpen,
      draft,
      articleId,
      copy.codeChrome.copy,
      copy.codeChrome.copyCode,
      copy.codeChrome.expand,
      copy.layout.code,
      imageSizes,
    ],
  )
  return <ReaderPreview {...preview} bodyBlocks={bodyBlocks} />
}
