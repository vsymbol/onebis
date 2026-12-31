import { memo, useEffect, useRef, useState, type CSSProperties, type FocusEvent, type ReactNode } from 'react'
import { DESK_MARK } from './deskMarks.tsx'
import { TOOL_MARK } from './toolMarks.tsx'
import { Button } from '../ui/Button'
import { cn } from '../ui/cn'
import { mediaAssetUrl, revealMedia, uploadMedia } from '../lib/http.ts'
import { useCopy } from '../lib/locale.tsx'
import { notifyImageCopyFailed, notifyImageCopyResult } from '../lib/copyFeedback.ts'
import { notify } from '../ui/Toast'
import { useImageSelected, type ImageSelection } from '../editor/PostPreview.tsx'
import { MarkedField } from '../editor/MarkedField.tsx'
import { ZoomImg } from './ImageLightbox.tsx'
import { isOverlayBlur } from './LeaveDirty.tsx'

export const IMAGE_ACCEPT = 'image/png,image/jpeg,image/webp,image/gif'
/** 封面字段（coverFile / cover / cover.art）的服务端校验不接受 GIF。 */
export const COVER_ACCEPT = 'image/png,image/jpeg,image/webp'

type CopyResult = 'copied' | 'downloaded'

type MediaKind = 'image' | 'video'

function useSingleMediaUpload(
  line: string,
  id: string,
  copy: ReturnType<typeof useCopy>,
  kind: MediaKind = 'image',
  onUploaded?: (file: string) => void,
  onPick?: (file: File) => void,
) {
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  async function choose(picked: File | undefined) {
    if (!picked) return
    if (onPick) {
      onPick(picked)
      if (inputRef.current) inputRef.current.value = ''
      return
    }
    if (!onUploaded) return
    setUploading(true)
    try {
      const result = await uploadMedia(line, id, picked, kind)
      onUploaded(result.file)
    } catch {
      notify(kind === 'video' ? copy.douyin.uploadFailed : copy.imageEdit.uploadFailed)
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }
  return { inputRef, uploading, choose }
}

/**
 * 每张图 / 每段视频共用的一条悬浮工具条：替换 / 打开 / 复制图 ｜ 删除，即刻图片片段在最左加 ↑↓。
 * 视频封面传 leading 加选帧，用 replaceLabel 把上传口写成「上传封面」。
 * 打开与替换直接走已有的媒体接口，调用方只关心替换后的文件名与删除；
 * 视频传 kind="video" 与 onPick，上传和保存由调用方接管。
 */
export function ImageActions({
  line,
  id,
  file,
  kind = 'image',
  leading,
  onUploaded,
  onPick,
  uploading: uploadingOutside,
  accept = IMAGE_ACCEPT,
  replaceLabel,
  onCopy,
  copyDisabled,
  onRemove,
  removeLabel,
  disabled,
  className,
}: {
  line: string
  id: string
  file: string
  kind?: MediaKind
  leading?: ReactNode
  onUploaded?: (file: string) => void
  onPick?: (file: File) => void
  uploading?: boolean
  accept?: string
  replaceLabel?: string
  onCopy?: () => Promise<CopyResult>
  copyDisabled?: boolean
  onRemove: () => void
  removeLabel?: string
  disabled?: boolean
  className?: string
}) {
  const copy = useCopy()
  const { inputRef, uploading: uploadingInside, choose } = useSingleMediaUpload(line, id, copy, kind, onUploaded, onPick)
  const uploading = uploadingOutside ?? uploadingInside

  async function open() {
    try {
      await revealMedia(line, id, file)
    } catch {
      notify(kind === 'video' ? copy.douyin.openVideoFailed : copy.outbox.openImageFailed)
    }
  }

  const replaceText = replaceLabel ?? (kind === 'video' ? copy.douyin.replaceVideo : copy.imageEdit.replace)
  const actionsText = kind === 'video' ? copy.douyin.videoActions : copy.imageEdit.actions
  const removeText = removeLabel ?? (kind === 'video' ? copy.douyin.removeVideo : copy.imageEdit.remove)
  const canReplace = Boolean(onUploaded || onPick)
  return (
    <div className={cn('dock-actions image-actions', className)} role="toolbar" aria-label={actionsText}>
      {leading}
      {canReplace ? (
        <>
          <input
            ref={inputRef}
            type="file"
            accept={accept}
            hidden
            onChange={(event) => void choose(event.target.files?.[0])}
          />
          <button
            type="button"
            className="icon-btn"
            aria-label={replaceText}
            title={replaceText}
            disabled={disabled || uploading}
            onClick={() => inputRef.current?.click()}
          >
            <DESK_MARK.upload aria-hidden />
          </button>
        </>
      ) : null}
      <button
        type="button"
        className="icon-btn"
        aria-label={copy.imageEdit.open}
        title={copy.imageEdit.open}
        disabled={disabled}
        onClick={() => void open()}
      >
        <DESK_MARK.folderOpen aria-hidden />
      </button>
      {onCopy ? (
        <button
          type="button"
          className="icon-btn"
          aria-label={copy.imageEdit.copy}
          title={copy.imageEdit.copy}
          disabled={disabled || copyDisabled}
          onClick={() => {
            if (disabled || copyDisabled) return
            void onCopy().then(notifyImageCopyResult, notifyImageCopyFailed)
          }}
        >
          <DESK_MARK.copy aria-hidden />
        </button>
      ) : null}
      <span className="image-actions-sep" aria-hidden />
      <button
        type="button"
        className="icon-btn image-actions-remove"
        aria-label={removeText}
        title={removeText}
        disabled={disabled}
        onClick={onRemove}
      >
        <TOOL_MARK.remove aria-hidden />
      </button>
    </div>
  )
}

/** 虚线空位：单击选图或选视频，上传后交给调用方落字段。 */
export function MediaPickBox({
  line,
  id,
  kind = 'image',
  onUploaded,
  onPick,
  uploading: uploadingOutside,
  accept = IMAGE_ACCEPT,
  label,
  dataEdit,
  className,
  busy: locked,
}: {
  line: string
  id: string
  kind?: MediaKind
  onUploaded?: (file: string) => void
  onPick?: (file: File) => void
  uploading?: boolean
  accept?: string
  label?: string
  dataEdit?: string
  className?: string
  busy?: boolean
}) {
  const copy = useCopy()
  const { inputRef, uploading: uploadingInside, choose } = useSingleMediaUpload(line, id, copy, kind, onUploaded, onPick)
  const uploading = uploadingOutside ?? uploadingInside
  const uploadingText = kind === 'video' ? copy.douyin.uploading : copy.imageEdit.uploading
  const pickText = label ?? (kind === 'video' ? copy.douyin.uploadVideo : copy.imageEdit.pick)
  const hintText = kind === 'video' ? copy.douyin.cutHint : accept.includes('gif') ? copy.imageEdit.hintGif : copy.imageEdit.hint

  return (
    <>
      <input ref={inputRef} type="file" accept={accept} hidden onChange={(event) => void choose(event.target.files?.[0])} />
      <button
        type="button"
        className={cn('image-pick', className)}
        data-edit={dataEdit}
        disabled={uploading || locked}
        onClick={() => inputRef.current?.click()}
      >
        <DESK_MARK.upload aria-hidden />
        <span className="image-pick-label">{uploading ? uploadingText : pickText}</span>
        <span className="image-pick-hint">{hintText}</span>
      </button>
    </>
  )
}

/**
 * 生图说明：与配图块卡尾同一套字段行，收起时显示行数，点开出现输入框，失焦收起。
 * 只在稿件台保存，不进正文、预览和导出。
 */
export function ImageNoteField({
  value,
  onChange,
  onCommit,
  onSeek,
  anchor,
  saved = false,
  locked = false,
  generated,
  prefix,
  className,
}: {
  value: string
  onChange: (text: string) => void
  onCommit?: () => void
  onSeek?: (anchor: string) => void
  anchor?: string
  saved?: boolean
  locked?: boolean
  generated?: readonly string[]
  prefix?: string
  className?: string
}) {
  const copy = useCopy()
  const [editing, setEditing] = useState(false)
  const fieldRef = useRef<HTMLTextAreaElement>(null)
  const empty = value.trim() === ''
  const marked = (generated ?? []).some((sentence) => sentence && value.includes(sentence))
  useEffect(() => {
    if (editing) fieldRef.current?.focus()
  }, [editing])

  if (!editing) {
    const lines = value.split('\n').filter((line) => line.trim() !== '').length
    return (
      <div className={cn('image-note', className)}>
        <button
          type="button"
          className="field-row"
          data-edit={anchor}
          aria-expanded={false}
          onClick={() => setEditing(true)}
        >
          <span className="body-col">{copy.blockUi.figureScript}</span>
          <span className={empty ? 'field-row-add' : marked ? 'field-row-value gen' : 'field-row-value'}>
            {prefix ? <span className="field-row-prefix">{prefix}</span> : null}
            {empty ? copy.blockUi.addField : copy.blockUi.figureScriptSummary(lines)}
          </span>
        </button>
      </div>
    )
  }

  return (
    <div className={cn('image-note', className)}>
      <div className="field-row">
        <p className="body-col">{copy.blockUi.figureScript}</p>
        <MarkedField
          ref={fieldRef}
          generated={generated}
          className={`ship-input body-grow${saved ? ' body-just-saved' : ''}`}
          rows={1}
          value={value}
          aria-label={copy.blockUi.figureScript}
          placeholder={copy.imageEdit.notePlaceholder(prefix?.replace(/\s*·\s*$/, ''))}
          disabled={locked}
          data-edit={anchor}
          onFocus={() => {
            if (anchor) onSeek?.(anchor)
          }}
          onChange={(event) => onChange(event.target.value)}
          onBlur={(event: FocusEvent<HTMLTextAreaElement>) => {
            if (isOverlayBlur(event)) return
            onCommit?.()
            setEditing(false)
          }}
          onKeyDown={(event) => {
            if (event.key === 'Escape') {
              event.preventDefault()
              event.currentTarget.blur()
            }
          }}
        />
      </div>
    </div>
  )
}

/**
 * 单图字段（封面、公众号封面、正文配图块共用）：有图时图上浮同一组四图标工具条，
 * 下方接生图说明；无图时是虚线空位 + 同一字段行。
 */
export function ImageField({
  line,
  id,
  value,
  src,
  onUploaded,
  onRemove,
  onCopy,
  copyDisabled,
  accept = COVER_ACCEPT,
  note,
  onNoteChange,
  onNoteCommit,
  label,
  pickLabel,
  ratio,
  fit = 'contain',
  onZoom,
  onImageSeek,
  dataEdit,
  width,
  height,
  fetchPriority,
  removeLabel,
  className,
  pickClassName,
  busy,
}: {
  line: string
  id: string
  value: string
  src?: string
  onUploaded: (file: string) => void
  onRemove: () => void
  onCopy?: () => Promise<CopyResult>
  copyDisabled?: boolean
  accept?: string
  note?: string
  onNoteChange?: (text: string) => void
  onNoteCommit?: () => void
  /** 有图时图片元素的无障碍名称。 */
  label?: string
  pickLabel?: string
  /** 封面比例，例如 '16 / 9' 或 '3 / 4'。 */
  ratio?: string
  fit?: 'contain' | 'cover'
  onZoom?: (src: string) => void
  /** 点选或聚焦图片时联动预览（公众号封面用）。 */
  onImageSeek?: () => void
  dataEdit?: string
  width?: number
  height?: number
  fetchPriority?: 'high'
  removeLabel?: string
  className?: string
  pickClassName?: string
  busy?: boolean
}) {
  const copy = useCopy()
  const url = value ? (src ?? mediaAssetUrl(line, id, value)) : ''
  const showNote = note != null && onNoteChange != null
  const imageClass = cn('image-field-img', fit === 'cover' && 'is-cover')
  const media = value ? (
    <div className="image-frame image-field-media" style={ratio ? { aspectRatio: ratio } : undefined}>
      {onZoom ? (
        <ZoomImg
          src={url}
          alt={label ?? ''}
          className={imageClass}
          data-edit={dataEdit}
          width={width}
          height={height}
          tabIndex={0}
          fetchPriority={fetchPriority}
          loading={fetchPriority === 'high' ? 'eager' : 'lazy'}
          decoding="async"
          onZoom={onZoom}
          onClick={onImageSeek}
          onFocus={onImageSeek}
        />
      ) : (
        <img
          className={imageClass}
          src={url}
          alt={label ?? ''}
          data-edit={dataEdit}
          width={width}
          height={height}
          fetchPriority={fetchPriority}
          loading={fetchPriority === 'high' ? 'eager' : 'lazy'}
          decoding="async"
          draggable={false}
        />
      )}
    </div>
  ) : (
    <MediaPickBox
      line={line}
      id={id}
      onUploaded={onUploaded}
      accept={accept}
      label={pickLabel}
      dataEdit={dataEdit}
      className={pickClassName}
      busy={busy}
    />
  )
  return (
    <div
      className={cn('image-field', className)}
      style={ratio ? ({ '--image-ratio': ratio } as CSSProperties) : undefined}
    >
      {media}
      {value ? (
        <ImageActions
          line={line}
          id={id}
          file={value}
          onUploaded={onUploaded}
          accept={accept}
          onCopy={onCopy}
          copyDisabled={copyDisabled}
          onRemove={onRemove}
          removeLabel={removeLabel ?? copy.imageEdit.remove}
          disabled={busy}
        />
      ) : null}
      {showNote ? (
        <ImageNoteField
          value={note}
          onChange={onNoteChange}
          onCommit={onNoteCommit}
          className="image-field-note"
        />
      ) : null}
    </div>
  )
}

export function ImageUploadButton({
  line,
  id,
  onUploaded,
  variant = 'secondary',
  appearance = 'button',
}: {
  line: string
  id: string
  onUploaded: (files: string[]) => void
  variant?: 'secondary' | 'ghost'
  appearance?: 'button' | 'tile'
}) {
  const copy = useCopy()
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)

  async function choose(files: FileList | null) {
    if (!files?.length) return
    setUploading(true)
    const uploaded: string[] = []
    try {
      for (const file of Array.from(files)) {
        const result = await uploadMedia(line, id, file, 'image')
        uploaded.push(result.file)
      }
      if (uploaded.length) onUploaded(uploaded)
    } catch {
      if (uploaded.length) onUploaded(uploaded)
      notify(copy.outbox.uploadImagesFailed)
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const label = uploading ? copy.outbox.uploadingImages : copy.outbox.uploadImages
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={IMAGE_ACCEPT}
        multiple
        hidden
        onChange={(event) => void choose(event.target.files)}
      />
      {appearance === 'tile' ? (
        <button type="button" className="xhs-thumb-add" disabled={uploading} onClick={() => inputRef.current?.click()}>
          <TOOL_MARK.insert className="size-5" aria-hidden />
          <span>{label}</span>
        </button>
      ) : (
        <Button type="button" size="sm" variant={variant} disabled={uploading} onClick={() => inputRef.current?.click()}>
          <TOOL_MARK.insert className="size-3.5" aria-hidden />
          {label}
        </Button>
      )}
    </>
  )
}

/** 图文和动态共用同一套缩略图、预览联动和图片操作；每张图一条图上工具条。 */
export const ImageThumb = memo(function ImageThumb({
  index,
  src,
  selection,
  label,
  coverLabel,
  imageLabel,
  showLabel = true,
  onSelect,
  actions,
}: {
  index: number
  src: string
  selection: ImageSelection
  label: string
  coverLabel: string
  imageLabel: string
  showLabel?: boolean
  onSelect: () => void
  actions?: ReactNode
}) {
  const selected = useImageSelected(selection, index)
  return (
    <div className={`xhs-thumb${selected ? ' is-current' : ''}`} data-image-edit-index={index}>
      <button
        type="button"
        className="xhs-thumb-select"
        aria-label={label}
        aria-pressed={selected}
        onClick={onSelect}
      >
        <div className="xhs-thumb-frame">
          <span className="xhs-thumb-no">{showLabel ? coverLabel : index + 1}</span>
          <img
            className="xhs-thumb-img"
            src={src}
            decoding="async"
            fetchPriority={index === 0 ? 'high' : undefined}
            loading={index === 0 ? undefined : 'lazy'}
            alt={imageLabel}
          />
        </div>
      </button>
      {actions}
    </div>
  )
})