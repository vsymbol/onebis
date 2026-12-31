import '@videojs/react/i18n/locales/zh-CN/register'
import { useEffect, useRef, useState } from 'react'
import {
  BufferingIndicator,
  Container,
  Controls,
  ErrorDialog,
  FullscreenButton,
  Gesture,
  Hotkey,
  MuteButton,
  PlayButton,
  Poster,
  StatusAnnouncer,
  Time,
  TimeSlider,
} from '@videojs/react'
import {
  FullscreenEnterIcon,
  FullscreenExitIcon,
  PauseIcon,
  PlayIcon,
  RestartIcon,
  SpinnerIcon,
  VolumeHighIcon,
  VolumeLowIcon,
  VolumeOffIcon,
} from '@videojs/react/icons'
import { createI18n } from '@videojs/react/i18n'
import { Video, VideoPlayer } from '@videojs/react/video'
import { ImageActions, MediaPickBox } from './ImageField.tsx'
import { mediaAssetUrl } from '../lib/http.ts'
import { useCopy, useLocale } from '../lib/locale.tsx'

const VIDEO_ACCEPT = 'video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov'

// 界面只有中英文：中文用内置 zh-CN 语言包静态注册，英文是播放器内置默认值，其余语言包不进城。
const { I18nProvider } = createI18n()

/** 取画面中心区域的平均亮度判断底色深浅，决定播放键用浅底还是深底。 */
export type PlayControlTone = 'dark' | 'light'

export function playControlTone(red: number, green: number, blue: number): PlayControlTone {
  const luminance = (0.2126 * red + 0.7152 * green + 0.0722 * blue) / 255
  return luminance < 0.55 ? 'dark' : 'light'
}

const PLAY_TONE_SAMPLE_SIZE = 24

function samplePlayTone(source: CanvasImageSource, width: number, height: number): PlayControlTone | null {
  if (!width || !height) return null
  const canvas = document.createElement('canvas')
  canvas.width = PLAY_TONE_SAMPLE_SIZE
  canvas.height = PLAY_TONE_SAMPLE_SIZE
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) return null
  const side = Math.min(width, height) * 0.32
  try {
    context.drawImage(
      source,
      (width - side) / 2,
      (height - side) / 2,
      side,
      side,
      0,
      0,
      PLAY_TONE_SAMPLE_SIZE,
      PLAY_TONE_SAMPLE_SIZE,
    )
    const { data } = context.getImageData(0, 0, PLAY_TONE_SAMPLE_SIZE, PLAY_TONE_SAMPLE_SIZE)
    let red = 0
    let green = 0
    let blue = 0
    for (let index = 0; index < data.length; index += 4) {
      red += data[index]
      green += data[index + 1]
      blue += data[index + 2]
    }
    const count = data.length / 4
    return playControlTone(red / count, green / count, blue / count)
  } catch {
    return null
  }
}

function usePlayTone(videoUrl: string, poster?: string) {
  const [tone, setTone] = useState<PlayControlTone>('dark')
  const videoRef = useRef<HTMLVideoElement>(null)
  useEffect(() => {
    setTone('dark')
    if (!videoUrl) return
    let cancelled = false
    const apply = (source: CanvasImageSource, width: number, height: number) => {
      if (cancelled) return
      const next = samplePlayTone(source, width, height)
      if (next) setTone(next)
    }
    const sampleVideo = () => {
      const video = videoRef.current
      if (video && video.readyState >= 2) apply(video, video.videoWidth, video.videoHeight)
    }
    if (poster) {
      const image = new Image()
      image.onload = () => apply(image, image.naturalWidth, image.naturalHeight)
      image.onerror = sampleVideo
      image.src = poster
    }
    const video = videoRef.current
    video?.addEventListener('loadeddata', sampleVideo)
    if (!poster) sampleVideo()
    return () => {
      cancelled = true
      video?.removeEventListener('loadeddata', sampleVideo)
    }
  }, [videoUrl, poster])
  return { tone, videoRef }
}

/**
 * 视频字段：在卡片中间居中显示 9:16 预览，空态与视频同宽同高不跳动。
 * 播放器基于 Video.js 10 的 VideoPlayer / Video 与官方 UI 组件（官方 Build your own skin 路径）：
 * 底部控制条只保留播放、静音、进度、时间与全屏，不渲染画中画按钮；视频元素同时禁用浏览器原生画中画入口。
 * 居中播放键按首帧或封面中心区亮度切换浅底/深底，任何画面都保持清晰；悬浮工具条复用图片字段，
 * 停在字段卡片右上角、视频框外，不盖住画面；替换与移除由调用方落字段并保存。
 */
export function VideoField({
  line,
  id,
  value,
  poster,
  onChoose,
  onRemove,
  uploading = false,
  busy = false,
  dataEdit,
}: {
  line: string
  id: string
  value: string
  poster?: string
  onChoose: (file: File) => void
  onRemove: () => void
  uploading?: boolean
  busy?: boolean
  dataEdit?: string
}) {
  const copy = useCopy()
  const { locale } = useLocale()
  const url = value ? mediaAssetUrl(line, id, value) : ''
  const locked = uploading || busy
  const { tone, videoRef } = usePlayTone(url, poster)
  return (
    <div className="image-field video-field" data-edit={dataEdit}>
      <div className="media-stage">
        {value ? (
          <div className="image-frame image-field-media video-frame">
            <I18nProvider locale={locale === 'zh' ? 'zh-CN' : 'en'}>
              <VideoPlayer key={url} poster={poster || undefined}>
                <Container className="video-skin-frame vf-skin" data-tone={tone}>
                  <Video
                    ref={videoRef}
                    src={url}
                    playsInline
                    preload="metadata"
                    fallback={null}
                    disablePictureInPicture
                    aria-label={copy.douyin.video}
                  />
                  <Poster.Root className="vf-poster">
                    <Poster.Image className="media-poster-image" />
                  </Poster.Root>
                  <div className="vf-center">
                    <PlayButton className="vf-center-play">
                      <PlayIcon />
                    </PlayButton>
                  </div>
                  <BufferingIndicator className="vf-buffering">
                    <SpinnerIcon className="vf-spinner" />
                  </BufferingIndicator>
                  <ErrorDialog.Root>
                    <ErrorDialog.Backdrop className="vf-dialog-backdrop" />
                    <ErrorDialog.Popup className="vf-dialog-popup">
                      <ErrorDialog.Title className="vf-dialog-title" />
                      <ErrorDialog.Description className="vf-dialog-description" />
                      <ErrorDialog.Close className="vf-dialog-close" />
                    </ErrorDialog.Popup>
                  </ErrorDialog.Root>
                  <Controls.Root>
                    <Controls.Content className="vf-controls">
                      <div className="vf-bar">
                        <TimeSlider.Root className="vf-slider">
                          <TimeSlider.Track className="vf-slider-track">
                            <TimeSlider.Buffer className="vf-slider-buffer" />
                            <TimeSlider.Fill className="vf-slider-fill" />
                          </TimeSlider.Track>
                          <TimeSlider.Thumb className="vf-slider-thumb" />
                        </TimeSlider.Root>
                        <div className="vf-row">
                          <PlayButton className="vf-button vf-play">
                            <RestartIcon className="vf-icon-restart" />
                            <PlayIcon className="vf-icon-play" />
                            <PauseIcon className="vf-icon-pause" />
                          </PlayButton>
                          <MuteButton className="vf-button vf-mute">
                            <VolumeOffIcon className="vf-icon-off" />
                            <VolumeLowIcon className="vf-icon-low" />
                            <VolumeHighIcon className="vf-icon-high" />
                          </MuteButton>
                          <Time.Group className="vf-time">
                            <Time.Value type="current" className="vf-time-current" />
                            <Time.Separator className="vf-time-sep" />
                            <Time.Value type="duration" className="vf-time-duration" />
                          </Time.Group>
                          <div className="vf-spacer" />
                          <FullscreenButton className="vf-button vf-fullscreen">
                            <FullscreenEnterIcon className="vf-icon-enter" />
                            <FullscreenExitIcon className="vf-icon-exit" />
                          </FullscreenButton>
                        </div>
                      </div>
                    </Controls.Content>
                  </Controls.Root>
                  <StatusAnnouncer className="vf-announcer" />
                  <Hotkey keys="Space" action="togglePaused" />
                  <Hotkey keys="k" action="togglePaused" />
                  <Hotkey keys="m" action="toggleMuted" />
                  <Hotkey keys="f" action="toggleFullscreen" />
                  <Hotkey keys="ArrowRight" action="seekStep" />
                  <Hotkey keys="ArrowLeft" action="seekStep" />
                  <Hotkey keys="l" action="seekStep" />
                  <Hotkey keys="j" action="seekStep" />
                  <Hotkey keys="0-9" action="seekToPercent" />
                  <Hotkey keys="Home" action="seekToPercent" value={0} />
                  <Hotkey keys="End" action="seekToPercent" value={100} />
                  <Gesture type="tap" action="togglePaused" pointer="mouse" region="center" />
                  <Gesture type="tap" action="toggleControls" pointer="touch" />
                  <Gesture type="doubletap" action="seekStep" region="left" />
                  <Gesture type="doubletap" action="toggleFullscreen" region="center" />
                  <Gesture type="doubletap" action="seekStep" region="right" />
                </Container>
              </VideoPlayer>
            </I18nProvider>
            {uploading ? (
              <span className="video-uploading" role="status" aria-live="polite">
                {copy.douyin.uploading}
              </span>
            ) : null}
          </div>
        ) : (
          <MediaPickBox
            line={line}
            id={id}
            kind="video"
            accept={VIDEO_ACCEPT}
            onPick={onChoose}
            uploading={uploading}
            busy={busy}
            className="video-pick"
          />
        )}
      </div>
      {value ? (
        <ImageActions
          line={line}
          id={id}
          file={value}
          kind="video"
          accept={VIDEO_ACCEPT}
          onPick={onChoose}
          uploading={uploading}
          onRemove={onRemove}
          disabled={locked}
          className="video-actions"
        />
      ) : null}
    </div>
  )
}
