import { useRef, useState } from 'react'
import { Upload, X } from 'lucide-react'
import { mediaAssetUrl, uploadMedia } from '../lib/http.ts'
import { useCopy } from '../lib/locale.tsx'
import { notify } from '../ui/Toast'

export function CoverImageField({
  line,
  id,
  value,
  onUploaded,
  onRemove,
}: {
  line: string
  id: string
  value: string
  onUploaded: (file: string) => void
  onRemove: () => void
}) {
  const copy = useCopy()
  const inputRef = useRef<HTMLInputElement>(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')

  async function choose(file: File | undefined) {
    if (!file) return
    setUploading(true)
    setError('')
    try {
      const result = await uploadMedia(line, id, file, 'image')
      onUploaded(result.file)
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : copy.platformField.label.cover
      setError(message)
      notify(copy.platformField.uploadCoverFailed)
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div className="cover-image-field" data-edit="head.cover">
      {value ? (
        <img
          className="cover-image-field__preview"
          src={mediaAssetUrl(line, id, value)}
          alt={copy.platformField.label.cover}
        />
      ) : null}
      <div className="cover-image-field__actions">
        <input
          ref={inputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          onChange={(event) => void choose(event.target.files?.[0])}
        />
        <button
          type="button"
          className="secondary-btn"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
        >
          <Upload aria-hidden />
          {uploading ? copy.platformField.uploadingCover : value ? copy.platformField.replaceCover : copy.platformField.uploadCover}
        </button>
        {value ? (
          <button type="button" className="icon-btn" aria-label={copy.platformField.removeCover} title={copy.platformField.removeCover} onClick={onRemove}>
            <X aria-hidden />
          </button>
        ) : null}
      </div>
      {error ? <p className="field-error" role="alert">{error}</p> : null}
    </div>
  )
}
