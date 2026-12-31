// @vitest-environment happy-dom
import { useEffect } from 'react'
import { screen, waitFor, within } from '@testing-library/react'
import { expect, test, vi } from 'vitest'
import { VideoField, playControlTone } from '../../web/src/components/VideoField.tsx'
import { useLocale } from '../../web/src/lib/locale.tsx'
import { renderWithProviders } from './helpers/render.tsx'

function pickFile(input: HTMLInputElement | null, file: File) {
  if (!input) throw new Error('missing file input')
  Object.defineProperty(input, 'files', { value: [file], configurable: true })
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

function SwitchToEnglish() {
  const { setPreference } = useLocale()
  useEffect(() => {
    setPreference('en')
  }, [setPreference])
  return null
}

test('视频字段空态居中选片，选片后进入上传态', async () => {
  const onChoose = vi.fn()
  const first = renderWithProviders(
    <VideoField line="douyin" id="p1" value="" onChoose={onChoose} onRemove={() => {}} dataEdit="cut" />,
  )
  expect(first.container.querySelector('.video-field.media-stage')).toBeNull()
  expect(first.container.querySelector('.video-field > .media-stage')).toBeTruthy()
  const pick = screen.getByRole('button', { name: /选择视频/ })
  expect(pick.textContent).toContain('MP4、WebM 或 MOV')
  expect(pick.textContent).toContain('2 GiB')
  expect(pick.getAttribute('type')).toBe('button')
  expect(first.container.querySelector('.video-field')?.getAttribute('data-edit')).toBe('cut')

  const file = new File(['clip'], 'clip.mp4', { type: 'video/mp4' })
  pickFile(first.container.querySelector<HTMLInputElement>('.video-field input[type="file"]'), file)
  expect(onChoose).toHaveBeenCalledWith(file)

  first.unmount()
  renderWithProviders(
    <VideoField line="douyin" id="p1" value="" onChoose={onChoose} onRemove={() => {}} uploading />,
  )
  const uploadingPick = screen.getByRole('button', { name: /正在上传视频/ }) as HTMLButtonElement
  expect(uploadingPick.disabled).toBe(true)
})

test('视频用 Video.js 皮肤显示并复用图片字段工具条，替换和移除都交给调用方', () => {
  const onChoose = vi.fn()
  const onRemove = vi.fn()
  const first = renderWithProviders(
    <VideoField
      line="douyin"
      id="p1"
      value="clip.mp4"
      poster="/media/douyin/p1/assets/cover.png"
      onChoose={onChoose}
      onRemove={onRemove}
      dataEdit="cut"
    />,
  )
  const player = screen.getByRole('group', { name: '媒体播放器' })
  expect(player.className).toContain('video-skin-frame')
  expect(player.className).toContain('vf-skin')
  expect(player.getAttribute('data-tone')).toBe('dark')
  expect(player.getAttribute('lang')).toBe('zh-CN')
  const video = first.container.querySelector<HTMLVideoElement>('.video-frame video')
  expect(video?.getAttribute('src')).toBe('/media/douyin/p1/assets/clip.mp4')
  expect(video?.getAttribute('aria-label')).toBe('视频')
  expect(video?.controls).toBe(false)
  expect(video?.hasAttribute('disablepictureinpicture')).toBe(true)
  expect(first.container.querySelector('button.media-pip-button')).toBeNull()
  expect(within(player).queryByRole('button', { name: /画中画/ })).toBeNull()
  expect(first.container.querySelector('.vf-center-play')).toBeTruthy()
  expect(first.container.querySelector('.video-frame .media-poster-image')?.getAttribute('src')).toBe(
    '/media/douyin/p1/assets/cover.png',
  )
  expect(within(player).getAllByRole('button', { name: '播放' }).length).toBeGreaterThan(0)

  const toolbar = screen.getByRole('toolbar', { name: '视频操作' })
  expect(first.container.querySelector('.video-field > .video-actions')).toBe(toolbar)
  expect(first.container.querySelector('.video-frame .image-actions')).toBeNull()
  expect(toolbar.closest('.video-frame')).toBeNull()
  const replace = within(toolbar).getByRole('button', { name: '替换视频' }) as HTMLButtonElement
  const remove = within(toolbar).getByRole('button', { name: '移除视频' }) as HTMLButtonElement
  expect(replace.disabled).toBe(false)
  expect(within(toolbar).getByRole('button', { name: '在文件管理器中显示' })).toBeTruthy()
  expect(remove.disabled).toBe(false)
  expect(first.container.querySelector('.video-file-name')).toBeNull()

  const replacement = new File(['next'], 'next.webm', { type: 'video/webm' })
  pickFile(first.container.querySelector<HTMLInputElement>('.video-actions input[type="file"]'), replacement)
  expect(onChoose).toHaveBeenCalledWith(replacement)
  remove.click()
  expect(onRemove).toHaveBeenCalledTimes(1)

  first.unmount()
  const uploading = renderWithProviders(
    <VideoField
      line="douyin"
      id="p1"
      value="clip.mp4"
      onChoose={onChoose}
      onRemove={onRemove}
      uploading
    />,
  )
  expect(uploading.container.querySelector('.video-uploading')?.textContent).toBe('正在上传视频…')
  expect(uploading.container.querySelector('.video-uploading')?.getAttribute('role')).toBe('status')
  const uploadingToolbar = screen.getByRole('toolbar', { name: '视频操作' })
  expect((within(uploadingToolbar).getByRole('button', { name: '替换视频' }) as HTMLButtonElement).disabled).toBe(true)
  expect((within(uploadingToolbar).getByRole('button', { name: '移除视频' }) as HTMLButtonElement).disabled).toBe(true)
})

test('居中播放键按画面中心亮度选择浅底或深底', () => {
  expect(playControlTone(15, 30, 58)).toBe('dark')
  expect(playControlTone(245, 247, 250)).toBe('light')
  expect(playControlTone(140, 140, 140)).toBe('dark')
})

test('英文界面下视频字段文案与播放器语言一起切换', async () => {
  renderWithProviders(
    <>
      <SwitchToEnglish />
      <VideoField line="douyin" id="p1" value="clip.mp4" onChoose={() => {}} onRemove={() => {}} />
    </>,
  )
  await waitFor(() => {
    expect(screen.getByRole('toolbar', { name: 'Video actions' })).toBeTruthy()
  })
  expect(screen.getByRole('button', { name: 'Replace video' })).toBeTruthy()
  expect(screen.getByRole('button', { name: 'Remove video' })).toBeTruthy()
  const player = screen.getByRole('group', { name: 'Media player' })
  expect(player.getAttribute('lang')).toBe('en')
  expect(within(player).getAllByRole('button', { name: 'Play' }).length).toBeGreaterThan(0)
})