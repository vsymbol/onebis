import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties } from 'react'
import { Button } from '../ui/Button.tsx'
import { DialogPopup, DialogRoot } from '../ui/Dialog.tsx'
import { notify } from '../ui/Toast.tsx'
import { COVER_ACCEPT, ImageActions, ImageNoteField } from './ImageField.tsx'
import { DESK_MARK } from './deskMarks.tsx'
import { FIELD_ANCHOR } from '../desk/outline.ts'
import { mediaAssetUrl, uploadMedia } from '../lib/http.ts'
import { copyMediaImage } from '../lib/imageCopy.ts'
import { useCopy } from '../lib/locale.tsx'

/** 帧带按视频时长铺满整条时间轴，只对当前可视范围按需解码，关闭弹层即释放。 */
const FRAME_MIN_COUNT = 16
const FRAME_MAX_COUNT = 120
const FRAME_VISIBLE_PREFETCH = 2
const FRAME_THUMB_WIDTH = 72
const FRAME_THUMB_HEIGHT = 96

/** 视频封面固定按 3:4 显示；从任意比例的视频帧取中心 3:4 区域，最多输出 1080 像素宽。 */
export function coverCrop(width: number, height: number) {
  const aspect = 3 / 4
  let sw = width
  let sh = sw / aspect
  if (sh > height) {
    sh = height
    sw = sh * aspect
  }
  const outW = Math.min(Math.round(sw), 1080)
  return {
    sx: Math.round((width - sw) / 2),
    sy: Math.round((height - sh) / 2),
    sw,
    sh,
    outW,
    outH: Math.round(outW / aspect),
  }
}

export function formatCoverTime(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0
  const minutes = Math.floor(safe / 60)
  const rest = safe - minutes * 60
  return `${minutes}:${rest.toFixed(2).padStart(5, '0')}`
}

/** 帧位数量按时长展开（约每秒 4 帧，16–120 帧），短到长视频都能在帧带里滚动定位。 */
function coverFrameCount(duration: number): number {
  if (!Number.isFinite(duration) || duration <= 0) return 0
  return Math.min(FRAME_MAX_COUNT, Math.max(FRAME_MIN_COUNT, Math.ceil(duration * 4)))
}

/** 把视频按时长等分成可点、可滚动的帧位置，避开末尾无法解码的一小段。 */
export function coverFrameTimes(duration: number, count = coverFrameCount(duration)): number[] {
  if (!Number.isFinite(duration) || duration <= 0 || count <= 0) return []
  if (count === 1) return [0]
  const end = Math.max(0, duration - 0.001)
  return Array.from({ length: count }, (_, index) => (end * index) / (count - 1))
}

/** 拖动时间滚动条时，把当前时间对应到最近的帧位。 */
function nearestFrameIndex(times: number[], target: number): number {
  if (!times.length) return 0
  const first = times[0] ?? 0
  const last = times[times.length - 1] ?? first
  if (times.length === 1 || last <= first) return 0
  const ratio = Math.min(1, Math.max(0, (target - first) / (last - first)))
  return Math.round(ratio * (times.length - 1))
}

function drawVideoFrame(video: HTMLVideoElement, canvas: HTMLCanvasElement): boolean {
  if (!video.videoWidth || !video.videoHeight) return false
  const context = canvas.getContext('2d')
  if (!context) return false
  const crop = coverCrop(video.videoWidth, video.videoHeight)
  canvas.width = crop.outW
  canvas.height = crop.outH
  context.drawImage(video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, crop.outW, crop.outH)
  return true
}

function drawFrameThumbnail(video: HTMLVideoElement, canvas: HTMLCanvasElement): string {
  if (!video.videoWidth || !video.videoHeight) return ''
  try {
    const context = canvas.getContext('2d')
    if (!context) return ''
    const crop = coverCrop(video.videoWidth, video.videoHeight)
    canvas.width = FRAME_THUMB_WIDTH
    canvas.height = FRAME_THUMB_HEIGHT
    context.drawImage(video, crop.sx, crop.sy, crop.sw, crop.sh, 0, 0, FRAME_THUMB_WIDTH, FRAME_THUMB_HEIGHT)
    return canvas.toDataURL('image/jpeg', 0.72)
  } catch {
    return ''
  }
}

function frameFile(canvas: HTMLCanvasElement): Promise<File> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('empty frame'))
        return
      }
      resolve(new File([blob], 'cover-frame.jpg', { type: 'image/jpeg' }))
    }, 'image/jpeg', 0.92)
  })
}

/**
 * 视频封面与视频同卡，内部沿用发布信息的左标签右控件两列：封面名与生图说明名同列左对齐，
 * 封面和按钮从控件列起笔，封面与生图说明之间用细线分隔。有封面时，选帧、上传封面、打开、
 * 复制图和删除收进和其他图片字段一样的悬浮工具条；没有封面时给出选帧和上传封面两个入口。
 * 选帧弹层提供可拖动的时间滚动条和按需解码的横向视频帧带，拖动、点选或方向键都立即更新预览。
 * 选定后落成一张普通封面图文件，继续走现有 cover 保存、预览和导出。
 */
export function VideoCoverPanel({
  line,
  id,
  video,
  cover,
  note,
  onCoverChange,
  onRemove,
  onNoteChange,
  onNoteCommit,
  busy,
}: {
  line: string
  id: string
  video: string
  cover: string
  note: string
  onCoverChange: (file: string) => void
  onRemove: () => void
  onNoteChange: (text: string) => void
  onNoteCommit?: () => void
  busy?: boolean
}) {
  const copy = useCopy()
  const [picking, setPicking] = useState(false)
  const [uploading, setUploading] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  async function uploadCover(file: File | undefined) {
    if (!file || uploading) return
    setUploading(true)
    try {
      const uploaded = await uploadMedia(line, id, file, 'image')
      onCoverChange(uploaded.file)
    } catch {
      notify(copy.platformField.uploadCoverFailed)
    } finally {
      setUploading(false)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  return (
    <div className="video-cover image-field" data-edit={`${FIELD_ANCHOR.meta}.cover`}>
      <span className="video-cover-label">{copy.platformField.label.cover}</span>
      <div className="video-cover-core">
        {cover ? (
          <div className="video-cover-frame">
            <img
              src={mediaAssetUrl(line, id, cover)}
              alt={copy.platformField.label.cover}
              loading="lazy"
              decoding="async"
              draggable={false}
            />
          </div>
        ) : (
          <div className="video-cover-frame video-cover-empty" aria-hidden="true">
            <DESK_MARK.upload aria-hidden />
          </div>
        )}
        {!cover ? (
          <div className="video-cover-actions">
            {video ? (
              <Button size="sm" variant="secondary" disabled={uploading} onClick={() => setPicking(true)}>
                {copy.douyin.pickFrame}
              </Button>
            ) : null}
            <Button size="sm" variant="secondary" disabled={uploading} onClick={() => inputRef.current?.click()}>
              {uploading ? copy.platformField.uploadingCover : copy.douyin.coverUpload}
            </Button>
          </div>
        ) : null}
      </div>
      {cover ? (
        <ImageActions
          line={line}
          id={id}
          file={cover}
          leading={
            video ? (
              <button
                type="button"
                className="icon-btn"
                aria-label={copy.douyin.pickFrame}
                title={copy.douyin.pickFrame}
                disabled={busy || uploading}
                onClick={() => setPicking(true)}
              >
                <DESK_MARK.frame aria-hidden />
              </button>
            ) : undefined
          }
          onPick={(file) => void uploadCover(file)}
          uploading={uploading}
          accept={COVER_ACCEPT}
          replaceLabel={copy.douyin.coverUpload}
          onCopy={() => copyMediaImage(line, id, cover)}
          onRemove={onRemove}
          disabled={busy}
        />
      ) : (
        <input
          ref={inputRef}
          type="file"
          accept={COVER_ACCEPT}
          hidden
          onChange={(event) => void uploadCover(event.target.files?.[0])}
        />
      )}
      <ImageNoteField
        value={note}
        onChange={onNoteChange}
        onCommit={onNoteCommit}
        className="image-field-note video-cover-note"
      />
      {picking && video ? (
        <CoverFrameDialog
          line={line}
          id={id}
          video={video}
          onOpenChange={setPicking}
          onCoverChange={(file) => {
            onCoverChange(file)
            setPicking(false)
          }}
        />
      ) : null}
    </div>
  )
}

function CoverFrameDialog({
  line,
  id,
  video,
  onOpenChange,
  onCoverChange,
}: {
  line: string
  id: string
  video: string
  onOpenChange: (open: boolean) => void
  onCoverChange: (file: string) => void
}) {
  const copy = useCopy()
  const radioName = useId()
  const [duration, setDuration] = useState(0)
  const [time, setTime] = useState(0)
  const [selected, setSelected] = useState(0)
  const [ready, setReady] = useState(false)
  const [seeking, setSeeking] = useState(false)
  const [frameFailed, setFrameFailed] = useState(false)
  const [applying, setApplying] = useState(false)
  const [samplerReady, setSamplerReady] = useState(false)
  const [thumbs, setThumbs] = useState<Record<number, string>>({})
  const [visible, setVisible] = useState<[number, number]>([0, FRAME_VISIBLE_PREFETCH * 2 + 3])
  const durationRef = useRef(0)
  const videoRef = useRef<HTMLVideoElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const samplerRef = useRef<HTMLVideoElement>(null)
  const samplerCanvasRef = useRef<HTMLCanvasElement>(null)
  const stripRef = useRef<HTMLDivElement>(null)
  const thumbsRef = useRef<Record<number, string>>({})
  const samplerWaiterRef = useRef<(() => void) | null>(null)
  const samplerTargetRef = useRef<number | null>(null)
  const sampleTokenRef = useRef(0)
  const scrollRafRef = useRef(0)
  const hasDurationRef = useRef(false)
  const probingRef = useRef(false)
  const frameTimes = useMemo(() => coverFrameTimes(duration), [duration])
  const slots = frameTimes.length ? frameTimes : Array.from({ length: FRAME_MIN_COUNT }, () => null)
  const maxTime = Math.max(0, duration - 0.001)
  const sliderValue = Math.min(Math.max(time, 0), maxTime)
  const progress = maxTime > 0 ? `${(sliderValue / maxTime) * 100}%` : '0%'

  useEffect(() => {
    thumbsRef.current = {}
    setThumbs({})
    setVisible([0, FRAME_VISIBLE_PREFETCH * 2 + 3])
    samplerTargetRef.current = null
    sampleTokenRef.current += 1
    const finish = samplerWaiterRef.current
    samplerWaiterRef.current = null
    finish?.()
  }, [frameTimes])

  useEffect(() => () => {
    if (scrollRafRef.current) cancelAnimationFrame(scrollRafRef.current)
    sampleTokenRef.current += 1
    const finish = samplerWaiterRef.current
    samplerWaiterRef.current = null
    finish?.()
  }, [])

  function draw() {
    const videoElement = videoRef.current
    const canvas = canvasRef.current
    if (!videoElement || !canvas) return false
    return drawVideoFrame(videoElement, canvas)
  }

  function markDrawn() {
    if (draw()) {
      setReady(true)
      setFrameFailed(false)
    }
  }

  function handlePreviewSeeked() {
    const videoElement = videoRef.current
    if (!videoElement) return
    setSeeking(false)
    if (Number.isFinite(videoElement.currentTime)) {
      setTime(videoElement.currentTime)
      setSelected(nearestFrameIndex(frameTimes, videoElement.currentTime))
    }
    if (draw()) {
      setReady(true)
      setFrameFailed(false)
    }
  }

  /**
   * WebM 录屏常要等数据下载完或跳到末尾才给出有限时长：metadata 时先记为 0，
   * 由 durationchange / timeupdate 补上；遇到 Infinity 时按浏览器通用做法跳到极远处逼出时长再回到开头。
   */
  function syncDuration() {
    const videoElement = videoRef.current
    if (!videoElement) return
    const raw = videoElement.duration
    const next = Number.isFinite(raw) && raw > 0 ? raw : 0
    if (!next) {
      if (raw === Infinity && !hasDurationRef.current && !probingRef.current) {
        probingRef.current = true
        videoElement.currentTime = 1e101
      }
      return
    }
    if (durationRef.current !== next) {
      durationRef.current = next
      setDuration(next)
    }
    probingRef.current = false
    if (hasDurationRef.current) return
    hasDurationRef.current = true
    setSelected(0)
    setTime(0)
    if (Math.abs(videoElement.currentTime) > 0.0005) {
      setSeeking(true)
      videoElement.currentTime = 0
      return
    }
    if (videoElement.readyState >= 2) {
      markDrawn()
      setSeeking(false)
    }
  }

  function chooseFrame(index: number) {
    const target = frameTimes[index]
    if (target == null) return
    setSelected(index)
    setTime(target)
    const videoElement = videoRef.current
    if (!videoElement) return
    if (Math.abs(videoElement.currentTime - target) < 0.0005) {
      if (videoElement.readyState >= 2) markDrawn()
      setSeeking(false)
      return
    }
    setSeeking(true)
    try {
      videoElement.currentTime = target
    } catch {
      setSeeking(false)
    }
  }

  function scrubTo(next: number) {
    if (!duration || frameFailed) return
    const target = Math.min(maxTime, Math.max(0, Number.isFinite(next) ? next : 0))
    setTime(target)
    setSelected(nearestFrameIndex(frameTimes, target))
    const videoElement = videoRef.current
    if (!videoElement) return
    if (Math.abs(videoElement.currentTime - target) < 0.0005) {
      if (videoElement.readyState >= 2) markDrawn()
      setSeeking(false)
      return
    }
    setSeeking(true)
    try {
      videoElement.currentTime = target
    } catch {
      setSeeking(false)
    }
  }

  function handleSamplerSeeked() {
    const sampler = samplerRef.current
    const target = samplerTargetRef.current
    if (!sampler || target == null || Math.abs(sampler.currentTime - target) > 0.004) return
    samplerTargetRef.current = null
    const finish = samplerWaiterRef.current
    samplerWaiterRef.current = null
    finish?.()
  }

  const updateVisibleRange = useCallback(() => {
    const strip = stripRef.current
    if (!strip || !frameTimes.length) return
    const width = strip.clientWidth
    const firstOption = strip.firstElementChild as HTMLElement | null
    const tileWidth = firstOption?.offsetWidth ?? 0
    if (width <= 0 || tileWidth <= 0) return
    const gap = Number.parseFloat(getComputedStyle(strip).columnGap) || 0
    const pitch = tileWidth + gap
    const start = Math.max(
      0,
      Math.min(frameTimes.length - 1, Math.floor(strip.scrollLeft / pitch) - FRAME_VISIBLE_PREFETCH),
    )
    const end = Math.max(
      start,
      Math.min(
        frameTimes.length - 1,
        Math.ceil((strip.scrollLeft + width) / pitch) + FRAME_VISIBLE_PREFETCH,
      ),
    )
    setVisible((prev) => (prev[0] === start && prev[1] === end ? prev : [start, end]))
  }, [frameTimes])

  function scheduleVisibleRange() {
    if (scrollRafRef.current) return
    if (typeof requestAnimationFrame !== 'function') {
      updateVisibleRange()
      return
    }
    scrollRafRef.current = requestAnimationFrame(() => {
      scrollRafRef.current = 0
      updateVisibleRange()
    })
  }

  useEffect(() => {
    if (frameTimes.length) updateVisibleRange()
  }, [frameTimes, updateVisibleRange])

  useEffect(() => {
    const selectedOption = stripRef.current?.children[selected] as HTMLElement | undefined
    selectedOption?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' })
  }, [selected, frameTimes.length])

  useEffect(() => {
    const sampler = samplerRef.current
    const canvas = samplerCanvasRef.current
    if (!sampler || !canvas || !samplerReady || !frameTimes.length || frameFailed) return
    const token = ++sampleTokenRef.current
    const start = Math.max(0, visible[0])
    const end = Math.min(frameTimes.length - 1, visible[1])
    let cancelled = false
    void (async () => {
      for (let index = start; index <= end; index += 1) {
        if (cancelled || token !== sampleTokenRef.current) return
        const target = frameTimes[index]
        if (target == null || thumbsRef.current[index]) continue
        await new Promise<void>((resolve) => {
          let settled = false
          let timer = 0
          const finish = () => {
            if (settled) return
            settled = true
            window.clearTimeout(timer)
            if (samplerWaiterRef.current === finish) samplerWaiterRef.current = null
            resolve()
          }
          timer = window.setTimeout(finish, 1200)
          samplerWaiterRef.current = finish
          samplerTargetRef.current = target
          try {
            if (Math.abs(sampler.currentTime - target) < 0.0005) {
              finish()
              return
            }
            sampler.currentTime = target
          } catch {
            finish()
          }
        })
        if (cancelled || token !== sampleTokenRef.current) return
        samplerTargetRef.current = null
        const url = drawFrameThumbnail(sampler, canvas)
        if (url) {
          thumbsRef.current[index] = url
          setThumbs({ ...thumbsRef.current })
        }
      }
    })()
    return () => {
      cancelled = true
      if (sampleTokenRef.current === token) sampleTokenRef.current += 1
      const finish = samplerWaiterRef.current
      samplerWaiterRef.current = null
      finish?.()
    }
  }, [frameFailed, frameTimes, samplerReady, visible])

  async function applyFrame() {
    const canvas = canvasRef.current
    if (!canvas || !ready || seeking || applying || frameFailed) return
    setApplying(true)
    try {
      const uploaded = await uploadMedia(line, id, await frameFile(canvas), 'image')
      onCoverChange(uploaded.file)
    } catch {
      notify(copy.platformField.uploadCoverFailed)
    } finally {
      setApplying(false)
    }
  }

  return (
    <DialogRoot
      open
      onOpenChange={(next) => {
        if (!next && applying) return
        onOpenChange(next)
      }}
    >
      <DialogPopup
        title={copy.douyin.coverFromFrame}
        size="sm"
        footer={
          <>
            <Button variant="ghost" size="sm" disabled={applying} onClick={() => onOpenChange(false)}>
              {copy.cancel}
            </Button>
            <Button
              variant="primary"
              size="sm"
              disabled={!ready || seeking || applying || frameFailed}
              onClick={applyFrame}
            >
              {applying ? copy.platformField.uploadingCover : copy.douyin.coverConfirm}
            </Button>
          </>
        }
      >
        <div className="cover-dialog-panel">
          <video
            ref={samplerRef}
            className="cover-frame-sampler"
            src={mediaAssetUrl(line, id, video)}
            muted
            playsInline
            preload="auto"
            disablePictureInPicture
            aria-hidden="true"
            tabIndex={-1}
            onLoadedData={() => setSamplerReady(true)}
            onSeeked={handleSamplerSeeked}
          />
          <canvas ref={samplerCanvasRef} className="cover-frame-sampler" aria-hidden="true" />
          <div className="cover-frame-picker">
            <figure className="cover-frame-item">
              <div className="cover-frame-video">
                <video
                  ref={videoRef}
                  src={mediaAssetUrl(line, id, video)}
                  muted
                  playsInline
                  preload="auto"
                  disablePictureInPicture
                  aria-label={copy.douyin.coverVideoLabel}
                  onLoadedMetadata={syncDuration}
                  onDurationChange={syncDuration}
                  onTimeUpdate={syncDuration}
                  onLoadedData={markDrawn}
                  onCanPlay={markDrawn}
                  onSeeked={handlePreviewSeeked}
                  onError={() => {
                    setFrameFailed(true)
                    setSeeking(false)
                  }}
                />
              </div>
              <figcaption className="cover-frame-caption">{copy.douyin.coverVideoLabel}</figcaption>
            </figure>
            <figure className="cover-frame-item">
              <div className="cover-frame-result">
                <canvas
                  ref={canvasRef}
                  className="cover-frame-canvas"
                  role="img"
                  aria-label={copy.douyin.coverPreviewLabel}
                />
              </div>
              <figcaption className="cover-frame-caption">{copy.douyin.coverPreviewLabel}</figcaption>
            </figure>
          </div>
          <div className="cover-frame-timeline">
            <div className="cover-frame-meta">
              <span className="cover-frame-time">
                <span className="cover-frame-now">{formatCoverTime(time)}</span>
                <span className="cover-frame-total">/ {formatCoverTime(duration)}</span>
              </span>
            </div>
            <div
              ref={stripRef}
              className="cover-frame-strip"
              role="radiogroup"
              aria-label={copy.douyin.coverFrameLabel}
              onScroll={scheduleVisibleRange}
            >
              {slots.map((frameTime, index) => (
                <label
                  key={index}
                  className="cover-frame-option"
                  title={frameTime == null ? undefined : formatCoverTime(frameTime)}
                >
                  <input
                    type="radio"
                    className="sr-only"
                    name={radioName}
                    value={index}
                    checked={selected === index}
                    disabled={frameTime == null || frameFailed}
                    aria-label={frameTime == null ? undefined : formatCoverTime(frameTime)}
                    onChange={() => chooseFrame(index)}
                  />
                  <span className="cover-frame-thumb">
                    {thumbs[index] ? <img src={thumbs[index]} alt="" draggable={false} /> : null}
                  </span>
                </label>
              ))}
            </div>
            <input
              type="range"
              className="cover-frame-scrubber"
              min={0}
              max={maxTime}
              step={0.01}
              value={sliderValue}
              disabled={!duration || frameFailed}
              aria-label={copy.douyin.coverTimelineLabel}
              aria-valuetext={formatCoverTime(sliderValue)}
              style={{ '--cover-progress': progress } as CSSProperties}
              onChange={(event) => scrubTo(Number(event.currentTarget.value))}
            />
          </div>
          {frameFailed ? (
            <p className="cover-frame-error" role="alert">
              {copy.douyin.coverFrameFailed}
            </p>
          ) : null}
        </div>
      </DialogPopup>
    </DialogRoot>
  )
}
