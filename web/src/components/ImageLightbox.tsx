import { type ImgHTMLAttributes, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { imageFileName } from '../editor/PreviewFrame.tsx'
import { useCopy } from '../lib/locale.tsx'
import { cssEasing, cssTimeMs, prefersReducedMotion } from '../lib/motion.ts'

/** 被双击缩略图的视口矩形，用来做灯箱的共享元素 FLIP 起点与回缩终点。 */
export type ZoomOrigin = { left: number; top: number; width: number; height: number }

/** 起点只在刚刚双击过缩略图时有效；超过这个时间窗就退回“居中弹入”。 */
const ORIGIN_FRESH_MS = 1000

let lastZoom: { rect: ZoomOrigin; at: number } | null = null

export function rememberZoomOrigin(rect: ZoomOrigin) {
  lastZoom = { rect, at: Date.now() }
}

export function freshZoomOrigin(): ZoomOrigin | null {
  if (!lastZoom) return null
  return Date.now() - lastZoom.at <= ORIGIN_FRESH_MS ? lastZoom.rect : null
}

/** WAAPI 的时长与曲线统一从主题层 token 读取（只留无样式环境的回退值），不在脚本里另抄一份参数。 */
function lightboxMotion() {
  return {
    openMs: cssTimeMs('--duration-exp-fast', 350),
    closeMs: cssTimeMs('--duration-eff-default', 200),
    scrimInMs: cssTimeMs('--duration-eff-default', 200),
    scrimOutMs: cssTimeMs('--duration-eff-fast', 150),
    expFast: cssEasing('--ease-exp-fast', 'cubic-bezier(0.42, 1.67, 0.21, 0.9)'),
    effDefault: cssEasing('--ease-eff-default', 'cubic-bezier(0.34, 0.8, 0.34, 1)'),
    press: cssEasing('--ease-press', 'cubic-bezier(0.3, 0, 0.7, 1)'),
  }
}

/** 计算从缩略图矩形到灯箱图片最终矩形的位移与缩放（FLIP）。 */
export function lightboxFlight(target: ZoomOrigin, origin: ZoomOrigin): { dx: number; dy: number; scale: number } | null {
  if (!target.width || !target.height) return null
  const dx = origin.left + origin.width / 2 - (target.left + target.width / 2)
  const dy = origin.top + origin.height / 2 - (target.top + target.height / 2)
  const scale = Math.max(origin.width / target.width, origin.height / target.height)
  return { dx, dy, scale }
}

export function ImageLightbox({ src, onClose }: { src: string; onClose: () => void }) {
  const copy = useCopy()
  const close = useRef(onClose)
  close.current = onClose
  const rootRef = useRef<HTMLDivElement>(null)
  const imgRef = useRef<HTMLImageElement>(null)
  const originRef = useRef<ZoomOrigin | null>(freshZoomOrigin())
  const closingRef = useRef(false)
  const [closing, setClosing] = useState(false)

  const requestClose = useCallback(() => {
    if (closingRef.current) return
    if (prefersReducedMotion() || typeof imgRef.current?.animate !== 'function') {
      close.current()
      return
    }
    closingRef.current = true
    setClosing(true)
  }, [])

  // 入场：遮罩 200ms 淡入；图片从被双击缩略图的矩形 FLIP 到位（350ms expressive fast），没有起点时居中 0.94→1 弹入。
  useEffect(() => {
    const root = rootRef.current
    const img = imgRef.current
    if (!root || !img || typeof root.animate !== 'function' || prefersReducedMotion()) return
    const motion = lightboxMotion()
    root.animate([{ opacity: 0 }, { opacity: 1 }], { duration: motion.scrimInMs, easing: motion.effDefault })
    let cancelled = false
    const play = () => {
      if (cancelled || typeof img.animate !== 'function') return
      const box = img.getBoundingClientRect()
      const origin = originRef.current
      const flight = origin ? lightboxFlight(box, origin) : null
      if (flight) {
        img.animate(
          [
            { transform: `translate(${flight.dx}px, ${flight.dy}px) scale(${flight.scale})` },
            { transform: 'translate(0px, 0px) scale(1)' },
          ],
          { duration: motion.openMs, easing: motion.expFast },
        )
      } else {
        img.animate(
          [
            { transform: 'scale(0.94)', opacity: 0.4 },
            { transform: 'scale(1)', opacity: 1 },
          ],
          { duration: motion.openMs, easing: motion.expFast },
        )
      }
    }
    if (img.complete && img.naturalWidth > 0) play()
    else {
      img.addEventListener('load', play, { once: true })
      img.addEventListener('error', play, { once: true })
    }
    return () => {
      cancelled = true
      img.removeEventListener('load', play)
      img.removeEventListener('error', play)
    }
  }, [])

  // 退场：沿原路回缩到缩略图（200ms press 曲线）；卸载由动画 finished 驱动，不再写死计时常量。
  useEffect(() => {
    if (!closing) return
    const root = rootRef.current
    const img = imgRef.current
    const finish = () => close.current()
    if (!root || !img || typeof img.animate !== 'function') {
      finish()
      return
    }
    const motion = lightboxMotion()
    root.animate([{ opacity: 1 }, { opacity: 0 }], { duration: motion.scrimOutMs, easing: motion.effDefault })
    const box = img.getBoundingClientRect()
    const origin = originRef.current
    const flight = origin ? lightboxFlight(box, origin) : null
    const anim = flight
      ? img.animate(
          [
            { transform: 'translate(0px, 0px) scale(1)' },
            { transform: `translate(${flight.dx}px, ${flight.dy}px) scale(${flight.scale})` },
          ],
          { duration: motion.closeMs, easing: motion.press, fill: 'forwards' },
        )
      : img.animate(
          [
            { transform: 'scale(1)', opacity: 1 },
            { transform: 'scale(0.95)', opacity: 0 },
          ],
          { duration: motion.closeMs, easing: motion.press, fill: 'forwards' },
        )
    let settled = false
    const once = () => {
      if (settled) return
      settled = true
      finish()
    }
    anim.finished.then(once, once)
  }, [closing])

  useEffect(() => {
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') requestClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prev
      window.removeEventListener('keydown', onKey)
    }
  }, [requestClose])

  return createPortal(
    <div
      ref={rootRef}
      className={closing ? 'lightbox is-closing' : 'lightbox'}
      role="dialog"
      aria-modal="true"
      aria-label={copy.preview.zoom}
      onClick={requestClose}
    >
      <img ref={imgRef} src={src} alt="" />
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
  const zoomable = Boolean(onZoom || onDoubleClick)
  const [failed, setFailed] = useState(false)
  useLayoutEffect(() => {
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
      className={[className, zoomable ? 'zoomable' : ''].filter(Boolean).join(' ') || undefined}
      alt={alt}
      draggable={false}
      onError={(event) => {
        setFailed(true)
        onError?.(event)
      }}
      onDoubleClick={zoomable ? (e) => {
        e.preventDefault()
        onDoubleClick?.(e)
        const next = e.currentTarget.currentSrc || e.currentTarget.src
        if (!next) return
        const box = e.currentTarget.getBoundingClientRect()
        rememberZoomOrigin({ left: box.left, top: box.top, width: box.width, height: box.height })
        onZoom?.(next)
      } : undefined}
    />
  )
}