import { memo, useRef, useState, type ReactNode } from 'react'
import { Plus, X } from 'lucide-react'
import { Button } from '../ui/Button'
import { uploadMedia } from '../lib/http.ts'
import { useCopy } from '../lib/locale.tsx'
import { notify } from '../ui/Toast'
import { useImageSelected, type ImageSelection } from '../editor/PostPreview.tsx'

export function ImageUploadButton({
  line,
  id,
  onUploaded,
  variant = 'secondary',
}: {
  line: string
  id: string
  onUploaded: (files: string[]) => void
  variant?: 'secondary' | 'ghost'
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

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        multiple
        hidden
        onChange={(event) => void choose(event.target.files)}
      />
      <Button type="button" size="sm" variant={variant} disabled={uploading} onClick={() => inputRef.current?.click()}>
        <Plus className="size-3.5" aria-hidden />
        {uploading ? copy.outbox.uploadingImages : copy.outbox.uploadImages}
      </Button>
    </>
  )
}

export function RemoveImageButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="icon-btn xhs-thumb-remove" aria-label={label} title={label} onClick={onClick}>
      <X aria-hidden />
    </button>
  )
}

/** 图文和动态共用同一套缩略图、预览联动和删除操作；下载等附加操作由 children 提供。 */
export const ImageThumb = memo(function ImageThumb({
  index,
  src,
  selection,
  label,
  coverLabel,
  imageLabel,
  showLabel = true,
  onSelect,
  children,
}: {
  index: number
  src: string
  selection: ImageSelection
  label: string
  coverLabel: string
  imageLabel: string
  showLabel?: boolean
  onSelect: () => void
  children?: ReactNode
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
        {showLabel ? <span className="ship-field-label">{coverLabel}</span> : null}
        <div className="xhs-thumb-frame">
          <span className="xhs-thumb-no">{index + 1}</span>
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
      {children}
    </div>
  )
})
