// @vitest-environment happy-dom
import { createRef } from 'react'
import { fireEvent, waitFor } from '@testing-library/react'
import { http, HttpResponse } from 'msw'
import { describe, expect, test } from 'vitest'
import type { Block } from '../../src/core/blocks.ts'
import { BlockPlatformPreview } from '../../web/src/editor/BlockPlatformPreview.tsx'
import { PreviewInteractionProvider } from '../../web/src/editor/PreviewControls.tsx'
import { PreviewSceneProvider } from '../../web/src/editor/PreviewScenes.tsx'
import { previewAuthorBio, type PreviewIdentity } from '../../web/src/editor/usePreviewIdentity.ts'
import { copyZh } from '../../web/src/lib/copy/zh.ts'
import { cleanMarkdown } from '../../web/src/lib/markdownText.ts'
import { metaOf } from '../../web/src/lib/publishMeta.ts'
import { renderWithProviders } from './helpers/render.tsx'
import { server } from './helpers/server.ts'

const copy = copyZh.platformPreview

const blocks: Block[] = [
  { type: 'paragraph', text: '正文段落' },
  { type: 'figure', file: 'a.png', script: '', caption: '图一' },
  { type: 'figure', file: 'b.png', script: '', caption: '图二' },
]

function renderZhihu(account: { name?: string; promise?: string } = {}) {
  server.use(http.get('/api/account/zhihu', () => HttpResponse.json({
    line: 'zhihu',
    name: '测试答主',
    promise: '关注产品与工程实践',
    avatarFile: '',
    pyramid: { idea: '', aims: [], layers: [] },
    avatarUrl: '',
    ...account,
  })))
  const rootRef = createRef<HTMLDivElement>()
  return renderWithProviders(
    <div ref={rootRef}>
      <PreviewSceneProvider line="zhihu" rootRef={rootRef}>
        <PreviewInteractionProvider>
          <BlockPlatformPreview
            line="zhihu"
            id="a1"
            title="如何兼顾真实与清晰"
            html="<p>正文段落</p>"
            excerpt={'**把说真话**和`得体`当成了对立面 来源'}
            blocks={blocks}
            meta={metaOf({})}
            empty={<p>暂无正文</p>}
            noTitle="无标题"
            publishedAt={null}
          />
        </PreviewInteractionProvider>
      </PreviewSceneProvider>
    </div>,
  )
}

describe('cleanMarkdown', () => {
  test('清除脚注、链接与强调标记并折叠空白', () => {
    expect(cleanMarkdown('## 标题\n- **把说真话**和`得体`当成\n[来源](https://example.com)\n\n[^1]: 注')).toBe('标题 把说真话和得体当成 来源')
  })
})

describe('previewAuthorBio', () => {
  const identity = (overrides: Partial<PreviewIdentity>): PreviewIdentity => ({
    name: '答主',
    promise: '一句话定位',
    ...overrides,
  })

  test('已配置账号时使用一句话定位作为作者简介', () => {
    expect(previewAuthorBio(identity({ promise: ' 专注产品与工程实践 ' }), copy.zhihuAuthorBio)).toBe('专注产品与工程实践')
  })

  test('占位身份、未加载或都为空时使用平台通用说明', () => {
    expect(previewAuthorBio(identity({ promise: '知乎', placeholder: true }), copy.zhihuAuthorBio)).toBe('知乎创作者')
    expect(previewAuthorBio(null, copy.zhihuAuthorBio)).toBe('知乎创作者')
    expect(previewAuthorBio(identity({ promise: '   ' }), copy.zhihuAuthorBio)).toBe('知乎创作者')
  })
})

describe('BlockPlatformPreview 知乎', () => {
  test('详情展示作者简介、meta 行与底栏评论输入胶囊，作者行保留关注', async () => {
    renderZhihu()
    const bio = document.querySelector<HTMLElement>('.zhihu-author-bio')
    expect(bio).toBeTruthy()
    await waitFor(() => expect(bio?.textContent).toBe('关注产品与工程实践'))
    expect(document.querySelector('.zhihu-detail-meta .zhihu-agree-entry')?.textContent).toContain(copy.zhihuAgreed)
    expect(document.querySelector('.zhihu-detail-meta .zhihu-listen-entry')?.textContent).toContain(copy.zhihuListenContent)
    expect(document.querySelector('.zhihu-dock-author')).toBeNull()
    const dockComment = document.querySelector<HTMLButtonElement>('.zhihu-detail-actions > .preview-comment-entry')
    expect(dockComment?.textContent).toBe(copy.zhihuJoinDiscussion)
    const authorFollow = document.querySelector<HTMLButtonElement>('.zhihu-author-row .preview-follow-button')
    expect(authorFollow?.textContent).toBe(`+ ${copy.follow}`)
    fireEvent.click(authorFollow!)
    expect(authorFollow?.textContent).toBe(copy.followedLabel)
    fireEvent.click(authorFollow!)
    expect(authorFollow?.textContent).toBe(`+ ${copy.follow}`)
  })

  test('未配置账号资料时作者和简介不编造，回落到渠道占位与通用简介', async () => {
    renderZhihu({ name: '', promise: '' })
    const authorName = document.querySelector<HTMLElement>('.zhihu-author-row .preview-author-name')
    await waitFor(() => expect(authorName?.textContent).toBe('知乎'))
    expect(document.querySelector('.zhihu-author-bio')?.textContent).toBe(copy.zhihuAuthorBio)
  })

  test('信息流摘要剥离 Markdown，双图、操作行与不感兴趣入口齐全', async () => {
    renderZhihu()
    fireEvent.click(await waitFor(() => document.querySelector<HTMLButtonElement>(`button[aria-label="${copy.backToFeed}"]`)!))
    await waitFor(() => expect(document.querySelector('.zhihu-feed-layout .preview-summary')).toBeTruthy())
    const summary = document.querySelector('.zhihu-feed-layout .preview-summary')!
    expect(summary.textContent).toBe('把说真话和得体当成了对立面 来源')
    expect(document.querySelectorAll('.zhihu-feed-figures img')).toHaveLength(2)
    expect(document.querySelectorAll('.zhihu-feed-actions .preview-actions-answer .preview-action-button')).toHaveLength(3)
    expect(document.querySelector('.zhihu-feed-actions .zhihu-feed-dismiss')).toBeTruthy()
    expect(document.querySelectorAll('.zhihu-main-tabs [data-preview-icon="zhihu-home"]')).toHaveLength(1)
    expect(document.querySelectorAll('.zhihu-main-tabs [data-preview-icon="zhihu-message"]')).toHaveLength(1)
    expect(document.querySelector('.zhihu-main-tabs [data-preview-action="zhihu-main-me"] .preview-avatar')).toBeTruthy()
  })
})
