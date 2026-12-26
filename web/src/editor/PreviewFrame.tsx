import { useCallback, useEffect, useRef, useState, type MouseEventHandler, type ReactNode, type Ref, type SyntheticEvent } from 'react'
import { useLocation } from 'react-router'
import { DESK_MARK } from '../components/deskMarks.tsx'
import { copyOf } from '../lib/copy/index.ts'
import { pathChannel, previewChrome, previewHost } from '../lib/labels.ts'
import { getLocale, useCopy } from '../lib/locale.tsx'
import { isStudioModalOpen } from '../lib/modalOpen.ts'
import { PreviewFeedback, PreviewInteractionProvider } from './PreviewControls.tsx'
import { PreviewSceneProvider, PreviewScenes } from './PreviewScenes.tsx'

export function imageFileName(src: string): string {
  const leaf = src.split('/').pop()?.split('?')[0] ?? ''
  if (!leaf) return copyOf(getLocale()).preview.image
  try {
    return decodeURIComponent(leaf)
  } catch {
    return leaf
  }
}

function replaceBrokenImage(img: HTMLImageElement) {
  const name = imageFileName(img.currentSrc || img.src)
  const box = document.createElement('div')
  box.className =
    'flex min-h-16 items-center justify-center rounded-md border border-dashed border-line bg-fill px-3 text-center text-xs text-muted'
  box.setAttribute('role', 'img')
  box.setAttribute('aria-label', name)
  const preview = img.getAttribute('data-preview')
  if (preview) box.setAttribute('data-preview', preview)
  box.textContent = name
  img.replaceWith(box)
}

export function PreviewFrame({
  children,
  paneRef,
  onClick,
  onDoubleClick,
  previewOpen = true,
}: {
  children?: ReactNode
  paneRef?: Ref<HTMLDivElement>
  onClick?: MouseEventHandler<HTMLDivElement>
  onDoubleClick?: MouseEventHandler<HTMLDivElement>
  previewOpen?: boolean
}) {
  const copy = useCopy()
  const { pathname } = useLocation()
  const channel = pathChannel(pathname)
  const chrome = previewChrome(channel)
  const [wide, setWide] = useState(false)
  const localRef = useRef<HTMLDivElement>(null)
  const wideAvailable = channel === 'sspai' || channel === 'v2ex' || channel === 'juejin' || channel === 'appinn'
  const setPreviewRef = useCallback((node: HTMLDivElement | null) => {
    localRef.current = node
    if (typeof paneRef === 'function') paneRef(node)
    else if (paneRef) paneRef.current = node
  }, [paneRef])

  useEffect(() => {
    setWide(false)
  }, [pathname, previewOpen])

  useEffect(() => {
    if (!wide) return
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return
      if (isStudioModalOpen()) return
      event.preventDefault()
      setWide(false)
    }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [wide])

  function onErrorCapture(event: SyntheticEvent) {
    const img = event.target
    // 只有正文 HTML 里的图片不属于 React。改掉 React 自己的图片节点后，下一次提交会删不到这个节点，整页被卸掉。
    if (img instanceof HTMLImageElement && (img.closest('.phone-body') || img.closest('.outbox-block-body'))) {
      replaceBrokenImage(img)
    }
  }

  const screen = children
  const wideToggle = wideAvailable ? (
    <button
      type="button"
      className="seg__item preview-wide-toggle"
      aria-pressed={wide}
      aria-controls="desk-preview-screen"
      aria-label={wide ? copy.preview.exitWide : copy.preview.wide}
      title={wide ? copy.preview.exitWide : copy.preview.wide}
      onClick={() => setWide((value) => !value)}
    >
      {wide ? <DESK_MARK.shrink aria-hidden /> : <DESK_MARK.expand aria-hidden />}
    </button>
  ) : null

  return (
    <PreviewInteractionProvider resetKey={pathname}>
    <PreviewSceneProvider line={channel ?? 'desk'} rootRef={localRef}>
    <div
      className={wide ? 'pane-preview pane-preview-wide' : 'pane-preview'}
      id="desk-preview"
      role="region"
      aria-label={copy.preview.label}
      tabIndex={0}
      ref={setPreviewRef}
      data-wide={wide || undefined}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
      onErrorCapture={onErrorCapture}
    >
      {chrome === 'phone' ? (
        <div className={`device-phone device-channel-${channel}`}>
          <div className="device-screen" id="desk-preview-screen">
          <PreviewScenes />
          <div className="device-screen-content">{screen}</div>
          </div>
          <span className="device-home" aria-hidden />
          <PreviewFeedback />
        </div>
      ) : null}
      {chrome === 'browser' ? (
        <div className="device-browser">
          <div className="device-browser-bar">
            <span className="device-traffic" aria-hidden>
              <span className="is-close" />
              <span className="is-min" />
              <span className="is-zoom" />
            </span>
            <p className="device-address">
              <DESK_MARK.lock aria-hidden />
              {previewHost(channel)}
            </p>
            <PreviewScenes trailing={wideToggle} />
          </div>
          <div className="device-screen" id="desk-preview-screen">
            <div className="device-screen-content">{screen}</div>
          </div>
          <PreviewFeedback />
        </div>
      ) : null}
      {chrome ? null : children}
    </div>
    </PreviewSceneProvider>
    </PreviewInteractionProvider>
  )
}
