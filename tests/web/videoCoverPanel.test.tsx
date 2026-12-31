// @vitest-environment happy-dom
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import { coverCrop, coverFrameTimes, formatCoverTime, VideoCoverPanel } from '../../web/src/components/VideoCoverPanel.tsx'
import { renderWithProviders } from './helpers/render.tsx'

test('视频封面按 3:4 取视频帧中心区域，时间按分秒两位小数显示', () => {
  expect(coverCrop(1080, 1920)).toEqual({ sx: 0, sy: 240, sw: 1080, sh: 1440, outW: 1080, outH: 1440 })
  expect(coverCrop(1920, 1080)).toEqual({ sx: 555, sy: 0, sw: 810, sh: 1080, outW: 810, outH: 1080 })
  expect(coverCrop(2160, 3840)).toMatchObject({ outW: 1080, outH: 1440 })
  expect(formatCoverTime(0)).toBe('0:00.00')
  expect(formatCoverTime(12.34)).toBe('0:12.34')
  expect(formatCoverTime(63.2)).toBe('1:03.20')
  expect(coverFrameTimes(0)).toEqual([])
  expect(coverFrameTimes(1.193)).toHaveLength(16)
  expect(coverFrameTimes(30)).toHaveLength(120)
  expect(coverFrameTimes(600)).toHaveLength(120)
  expect(coverFrameTimes(1.193)[0]).toBe(0)
  expect(coverFrameTimes(1.193).at(-1)).toBeCloseTo(1.192, 5)
  expect(coverFrameTimes(1.193)[4]).toBeGreaterThan(coverFrameTimes(1.193)[3] ?? 0)
})

test('封面与视频同卡：有封面时选帧、上传封面和图片操作收进悬浮工具条，选帧弹层只做选帧，取消不改封面', async () => {
  const onCoverChange = vi.fn()
  const onRemove = vi.fn()
  const view = renderWithProviders(
    <VideoCoverPanel
      line="douyin"
      id="p1"
      video="clip.webm"
      cover="cover.png"
      note="暖色窗光。"
      onCoverChange={onCoverChange}
      onRemove={onRemove}
      onNoteChange={() => {}}
    />,
  )
  expect(view.container.querySelector('.video-cover')?.getAttribute('data-edit')).toBe('field.meta.cover')
  expect(view.container.querySelector('.video-cover.image-field')).toBeTruthy()
  expect(view.container.querySelector('.video-cover-label')?.textContent).toBe('封面')
  expect(view.container.querySelector('.video-cover-core .video-cover-frame img')?.getAttribute('src')).toBe('/media/douyin/p1/assets/cover.png')
  expect(view.container.querySelector('.video-cover-core .video-cover-frame img')?.getAttribute('alt')).toBe('封面')
  expect(screen.queryByRole('button', { name: '更换封面' })).toBeNull()
  expect(screen.queryByRole('button', { name: '添加封面' })).toBeNull()
  const toolbar = screen.getByRole('toolbar', { name: '图片操作' })
  expect(toolbar.parentElement?.classList.contains('video-cover')).toBe(true)
  expect(within(toolbar).queryByRole('button', { name: '替换图片' })).toBeNull()
  const pick = within(toolbar).getByRole('button', { name: '选帧' })
  expect(within(toolbar).getByRole('button', { name: '上传封面' })).toBeTruthy()
  expect(within(toolbar).getByRole('button', { name: '在文件管理器中显示' })).toBeTruthy()
  expect(within(toolbar).getByRole('button', { name: '复制图' })).toBeTruthy()
  expect(within(toolbar).getByRole('button', { name: '删除' })).toBeTruthy()
  expect(view.container.querySelector('.image-field-note .field-row-value')?.textContent).toBe('1 行')
  expect(view.container.querySelector('.image-field-note .field-row-prefix')).toBeNull()

  fireEvent.click(pick)
  await waitFor(() => expect(screen.getByRole('dialog')).toBeTruthy())
  const dialog = screen.getByRole('dialog')
  expect(within(dialog).getByText('从视频选帧')).toBeTruthy()
  expect(within(dialog).queryByRole('button', { name: /上传/ })).toBeNull()
  expect(within(dialog).queryByText('封面来源')).toBeNull()
  expect(dialog.querySelector('canvas[aria-label="封面预览"]')).toBeTruthy()
  expect(dialog.querySelector('video')?.hasAttribute('disablepictureinpicture')).toBe(true)
  expect(within(dialog).getByText('视频画面')).toBeTruthy()
  expect(within(dialog).getByText('封面预览')).toBeTruthy()
  expect(within(dialog).getByRole('button', { name: '设为封面' })).toBeTruthy()
  expect(within(dialog).queryByRole('button', { name: '上一帧' })).toBeNull()
  expect(within(dialog).queryByRole('button', { name: '下一帧' })).toBeNull()
  expect(within(dialog).getByRole('slider', { name: '封面时间轴' })).toBeTruthy()
  expect(within(dialog).getByRole('radiogroup', { name: '选择封面帧' })).toBeTruthy()
  expect(within(dialog).getAllByRole('radio')).toHaveLength(16)
  fireEvent.click(within(dialog).getByRole('button', { name: '取消' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
  expect(onCoverChange).not.toHaveBeenCalled()
  expect(onRemove).not.toHaveBeenCalled()
})

test('没有封面时在封面旁直接给出选帧和上传封面，不显示图片工具条', async () => {
  renderWithProviders(
    <VideoCoverPanel
      line="douyin"
      id="p1"
      video="clip.webm"
      cover=""
      note=""
      onCoverChange={() => {}}
      onRemove={() => {}}
      onNoteChange={() => {}}
    />,
  )
  expect(screen.queryByRole('toolbar', { name: '图片操作' })).toBeNull()
  expect(screen.getByRole('button', { name: '选帧' })).toBeTruthy()
  expect(screen.getByRole('button', { name: '上传封面' })).toBeTruthy()
  const input = screen.getByRole('button', { name: '上传封面' }).closest('.video-cover')?.querySelector('input[type="file"]')
  expect(input?.getAttribute('accept')).toBe('image/png,image/jpeg,image/webp')
  fireEvent.click(screen.getByRole('button', { name: '选帧' }))
  await waitFor(() => expect(screen.getByRole('dialog', { name: '从视频选帧' })).toBeTruthy())
  expect(screen.getByRole('dialog').querySelector('input[type="file"]')).toBeNull()
  fireEvent.click(screen.getByRole('button', { name: '取消' }))
  await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull())
})

test('没有视频时只给出上传封面入口，不弹窗', () => {
  renderWithProviders(
    <VideoCoverPanel
      line="douyin"
      id="p1"
      video=""
      cover=""
      note=""
      onCoverChange={() => {}}
      onRemove={() => {}}
      onNoteChange={() => {}}
    />,
  )
  expect(screen.queryByRole('button', { name: '选帧' })).toBeNull()
  expect(screen.getByRole('button', { name: '上传封面' })).toBeTruthy()
  expect(screen.queryByRole('dialog')).toBeNull()
})

test('没有视频的有封面只保留上传封面工具条按钮，不出现选帧', () => {
  renderWithProviders(
    <VideoCoverPanel
      line="douyin"
      id="p1"
      video=""
      cover="cover.png"
      note=""
      onCoverChange={() => {}}
      onRemove={() => {}}
      onNoteChange={() => {}}
    />,
  )
  const toolbar = screen.getByRole('toolbar', { name: '图片操作' })
  expect(within(toolbar).queryByRole('button', { name: '选帧' })).toBeNull()
  expect(within(toolbar).getByRole('button', { name: '上传封面' })).toBeTruthy()
  expect(within(toolbar).getByRole('button', { name: '删除' })).toBeTruthy()
})

afterEach(() => {
  vi.restoreAllMocks()
})

test('上传封面直接选本机图片，上传中按钮禁用并换成上传中文案，成功后交回封面文件且不弹窗', async () => {
  let finish!: (response: Response) => void
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise<Response>((resolve) => { finish = resolve }))
  const onCoverChange = vi.fn()
  const view = renderWithProviders(
    <VideoCoverPanel
      line="douyin"
      id="p1"
      video=""
      cover=""
      note=""
      onCoverChange={onCoverChange}
      onRemove={() => {}}
      onNoteChange={() => {}}
    />,
  )
  const input = view.container.querySelector('input[type="file"]')
  if (!input) throw new Error('缺少封面上传输入框')
  expect(input.getAttribute('accept')).toBe('image/png,image/jpeg,image/webp')
  fireEvent.change(input, { target: { files: [new File(['cover'], 'cover.png', { type: 'image/png' })] } })
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
  expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/api/media/douyin/p1/image')
  const busy = screen.getByRole('button', { name: '正在上传封面…' }) as HTMLButtonElement
  expect(busy.disabled).toBe(true)
  expect(screen.queryByRole('dialog')).toBeNull()
  finish(new Response(JSON.stringify({ file: 'cover.png' }), { status: 200, headers: { 'content-type': 'application/json' } }))
  await waitFor(() => expect(onCoverChange).toHaveBeenCalledWith('cover.png'))
})

test('有封面时上传封面从工具条直接选文件，不弹窗', async () => {
  let finish!: (response: Response) => void
  const fetchMock = vi.spyOn(globalThis, 'fetch').mockReturnValue(new Promise<Response>((resolve) => { finish = resolve }))
  const onCoverChange = vi.fn()
  const view = renderWithProviders(
    <VideoCoverPanel
      line="douyin"
      id="p1"
      video="clip.webm"
      cover="cover.png"
      note=""
      onCoverChange={onCoverChange}
      onRemove={() => {}}
      onNoteChange={() => {}}
    />,
  )
  const toolbar = screen.getByRole('toolbar', { name: '图片操作' })
  const input = toolbar.querySelector('input[type="file"]')
  if (!input) throw new Error('缺少封面上传输入框')
  expect(input.getAttribute('accept')).toBe('image/png,image/jpeg,image/webp')
  fireEvent.change(input, { target: { files: [new File(['cover'], 'next.png', { type: 'image/png' })] } })
  await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1))
  expect(String(fetchMock.mock.calls[0]?.[0])).toContain('/api/media/douyin/p1/image')
  expect((within(toolbar).getByRole('button', { name: '上传封面' }) as HTMLButtonElement).disabled).toBe(true)
  expect(screen.queryByRole('dialog')).toBeNull()
  expect(view.container.querySelector('.video-cover')).toBeTruthy()
  finish(new Response(JSON.stringify({ file: 'next.png' }), { status: 200, headers: { 'content-type': 'application/json' } }))
  await waitFor(() => expect(onCoverChange).toHaveBeenCalledWith('next.png'))
})
