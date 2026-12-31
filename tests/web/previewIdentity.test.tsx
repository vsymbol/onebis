// @vitest-environment happy-dom
import { createRef } from 'react'
import { cleanup, fireEvent, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, test } from 'vitest'
import { OutboxPreview } from '../../web/src/editor/OutboxPreview.tsx'
import { PreviewAuthor, createImageSelection } from '../../web/src/editor/PostPreview.tsx'
import { PreviewInteractionProvider } from '../../web/src/editor/PreviewControls.tsx'
import { PreviewSceneProvider } from '../../web/src/editor/PreviewScenes.tsx'
import { previewHandle, previewProfileBio, type PreviewIdentity } from '../../web/src/editor/usePreviewIdentity.ts'
import { renderWithProviders } from './helpers/render.tsx'
import { server } from './helpers/server.ts'

const identity = (overrides: Partial<PreviewIdentity> = {}): PreviewIdentity => ({
  name: '作者',
  promise: '一句话定位',
  ...overrides,
})

function renderPreview(line: 'x' | 'weibo' | 'bluesky' | 'mastodon' | 'xiaohongshu', account: { name?: string; promise?: string; handle?: string; location?: string } = {}) {
  server.use(http.get(`/api/account/${line}`, () => HttpResponse.json({
    line,
    name: '测试作者',
    promise: '一句话定位',
    handle: 'onebis_preview',
    location: '上海',
    avatarFile: '',
    pyramid: { idea: '', aims: [], layers: [] },
    avatarUrl: '',
    ...account,
  })))
  const rootRef = createRef<HTMLDivElement>()
  return renderWithProviders(
    <div ref={rootRef}>
      <PreviewSceneProvider line={line} rootRef={rootRef}>
        <PreviewInteractionProvider>
          <OutboxPreview
            line={line}
            title="测试标题"
            body="测试正文"
            topics={[]}
            images={[]}
            imageSelection={createImageSelection()}
            onRevealImage={() => {}}
            noTitle="无标题"
            emptyBody="暂无正文"
            noteImagesLabel="配图"
            publishedAt="2026-11-20T09:30:00+08:00"
          />
        </PreviewInteractionProvider>
      </PreviewSceneProvider>
    </div>,
  )
}

describe('previewIdentity helpers', () => {
  test('公众号简介优先用一句话定位，占位身份或与名称重复时留空', () => {
    expect(previewProfileBio(identity({ promise: ' 专注产品与工程实践 ' }))).toBe('专注产品与工程实践')
    expect(previewProfileBio(identity({ name: '同名', promise: '同名' }))).toBe('')
    expect(previewProfileBio(identity({ promise: '公众号', placeholder: true }))).toBe('')
    expect(previewProfileBio(null)).toBe('')
  })

  test('账号标识只格式化已填写的 handle，不根据昵称编造', () => {
    expect(previewHandle(identity({ handle: 'onebis.bsky.social' }))).toBe('@onebis.bsky.social')
    expect(previewHandle(identity({ handle: '@user@example.social' }))).toBe('@user@example.social')
    expect(previewHandle(identity({ handle: '  ' }))).toBe('')
    expect(previewHandle(identity({ handle: 'ignored', placeholder: true }))).toBe('')
    expect(previewHandle(null)).toBe('')
  })
})

describe('PreviewAuthor', () => {
  test('有账号标识时在昵称后显示 handle', () => {
    const { container } = renderWithProviders(<PreviewAuthor name="测试作者" handle="@onebis_preview" avatarUrl="" timeline />)
    expect(container.querySelector('.preview-author-name')?.textContent).toBe('测试作者')
    expect(container.querySelector('.preview-author-handle')?.textContent).toBe('@onebis_preview')
    expect(container.querySelector('.preview-author-meta.has-handle')).toBeTruthy()
  })
})

describe('社交平台预览身份与关注', () => {
  test('X 作者行显示平台 handle', async () => {
    renderPreview('x')
    await waitFor(() => expect(document.querySelector('.preview-author-handle')?.textContent).toBe('@onebis_preview'))
  })

  test('微博信息流作者行显示 +关注，并与详情共享关注状态', async () => {
    renderPreview('weibo')
    const detailFollow = await waitFor(() => {
      const button = document.querySelector<HTMLButtonElement>('.weibo-detail-follow')
      expect(button).toBeTruthy()
      return button!
    })
    fireEvent.click(document.querySelector<HTMLButtonElement>('[data-preview-action="weibo-back"]')!)
    const feedFollow = await waitFor(() => {
      const button = document.querySelector<HTMLButtonElement>('.weibo-feed-follow')
      expect(button).toBeTruthy()
      return button!
    })
    expect(feedFollow.textContent).toBe('+关注')
    expect(document.querySelector('.weibo-feed-more')).toBeTruthy()
    expect(detailFollow.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(feedFollow)
    expect(feedFollow.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(document.querySelector<HTMLElement>('.outbox-platform-preview.platform-weibo.is-feed')!)
    const detailFollowAfter = await waitFor(() => {
      const button = document.querySelector<HTMLButtonElement>('.weibo-detail-follow')
      expect(button).toBeTruthy()
      return button!
    })
    expect(detailFollowAfter.getAttribute('aria-pressed')).toBe('true')
  })

  test('小红书信息流在填写地区后显示同城频道', async () => {
    renderPreview('xiaohongshu', { location: '上海' })
    const back = await waitFor(() => {
      const button = document.querySelector<HTMLButtonElement>('[data-preview-action="xhs-back"]')
      expect(button).toBeTruthy()
      return button!
    })
    fireEvent.click(back)
    await waitFor(() => expect(document.querySelector('.note-feed-channels')).toBeTruthy())
    const channels = [...document.querySelectorAll<HTMLElement>('.note-feed-channels .preview-action-button')].map((node) => node.textContent)
    expect(channels).toEqual(['关注', '发现', '上海'])
  })

  test('Bluesky 和 Mastodon 作者行显示平台 handle', async () => {
    for (const line of ['bluesky', 'mastodon'] as const) {
      renderPreview(line)
      await waitFor(() => expect(document.querySelector('.preview-author-handle')?.textContent).toBe('@onebis_preview'))
      cleanup()
    }
  })
})
