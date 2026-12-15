import { type ImgHTMLAttributes, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { imageFileName } from '../editor/PreviewFrame.tsx'
import { useCopy } from '../lib/locale.tsx'

export function ImageLightbox({ src, onClose }: { src: string; onClose: () => void }) {
  const copy = useCopy()
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') close.current()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [])
  return createPortal(
    <div className="lightbox" role="dialog" aria-modal="true" aria-label={copy.preview.zoom} onClick={onClose}>
      <img src={src} alt="" />
    </div>,
    document.body,
  )
}

export function ZoomImg({
  className,
  alt = '',
  onZoom,
  onDoubleClick,
  onError,
  src,
  'data-edit': dataEdit,
  ...rest
}: ImgHTMLAttributes<HTMLImageElement> & { onZoom?: (src: string) => void; 'data-edit'?: string }) {
  const srcKey = typeof src === 'string' ? src : ''
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    setFailed(false)
  }, [srcKey])
  if (failed && srcKey) {
    const name = imageFileName(srcKey)
    return (
      <div
        className={
          className
            ? `${className} flex min-h-16 items-center justify-center rounded-md border border-dashed border-line bg-fill px-3 text-center text-xs text-muted`
            : 'flex min-h-16 items-center justify-center rounded-md border border-dashed border-line bg-fill px-3 text-center text-xs text-muted'
        }
        role="img"
        aria-label={name}
        data-edit={dataEdit}
      >
        {name}
      </div>
    )
  }
  return (
    <img
      {...rest}
      data-edit={dataEdit}
      src={src}
      className={className ? `${className} zoomable` : 'zoomable'}
      alt={alt}
      draggable={false}
      onError={(event) => {
        setFailed(true)
        onError?.(event)
      }}
      onDoubleClick={(e) => {
        e.preventDefault()
        onDoubleClick?.(e)
        const next = e.currentTarget.currentSrc || e.currentTarget.src
        if (next) onZoom?.(next)
      }}
    />
  )
}
