import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import {
  ChannelsCommentIcon,
  ChannelsHeartIcon,
  ChannelsShareIcon,
  ChannelsThumbIcon,
  DouyinCommentIcon,
  DouyinHeartIcon,
  DouyinShareIcon,
  DouyinStarIcon,
  JikeNoticeIcon,
  JikeTimelineIcon,
  JikeTownIcon,
  XHomeIcon,
} from '../../web/src/editor/previewPlatformIcons.tsx'

test('微信系四枚图标共用 28dp 盒与 1.4dp 描边：viewBox 外扩 2%，墨迹外框收到 21.3dp', () => {
  const channels = [
    [ChannelsThumbIcon, 'channels-thumb'],
    [ChannelsShareIcon, 'channels-share'],
    [ChannelsHeartIcon, 'channels-heart'],
    [ChannelsCommentIcon, 'channels-comment'],
  ] as const
  for (const [Icon, name] of channels) {
    const html = renderToStaticMarkup(createElement(Icon))
    expect(html, name).toContain('viewBox="-0.56 -0.56 29.12 29.12"')
    expect(html, name).toContain('stroke-width="1.4"')
    expect(html, name).toContain('fill="none"')
    expect(html, name).toContain('stroke="currentColor"')
    expect(html, name).toContain('stroke-linecap="round"')
    expect(html, name).toContain('stroke-linejoin="round"')
    expect(html, name).toContain('aria-hidden="true"')
    expect(html, name).toContain(`data-preview-icon="${name}"`)
    expect(html, name).not.toContain('lucide')
  }
})

test('抖音右侧栏是实心图标：心形、三点镂空圆气泡、五角星、回弯箭头', () => {
  const heart = renderToStaticMarkup(createElement(DouyinHeartIcon))
  expect(heart).toContain('fill="currentColor"')
  expect(heart).toContain('data-preview-icon="douyin-heart"')
  expect(heart).not.toContain('stroke="currentColor"')

  const comment = renderToStaticMarkup(createElement(DouyinCommentIcon))
  expect(comment).toContain('fill="currentColor"')
  expect(comment).toContain('fill-rule="evenodd"')
  expect(comment).toContain('data-preview-icon="douyin-comment"')

  const star = renderToStaticMarkup(createElement(DouyinStarIcon))
  expect(star).toContain('fill="currentColor"')
  expect(star).toContain('stroke-width="1.5"')
  expect(star).toContain('data-preview-icon="douyin-star"')

  const share = renderToStaticMarkup(createElement(DouyinShareIcon))
  expect(share).toContain('data-preview-icon="curved-share"')
  expect(share).toContain('fill="currentColor"')
  expect(share).toContain('stroke="none"')
})

test('即刻底栏各用专属图标：实心动态剪影、线框楼宇加右括弧、线框气泡', () => {
  const timeline = renderToStaticMarkup(createElement(JikeTimelineIcon))
  expect(timeline).toContain('fill="currentColor"')
  expect(timeline).toContain('data-preview-icon="jike-timeline"')
  expect(timeline).not.toContain('lucide')

  const town = renderToStaticMarkup(createElement(JikeTownIcon))
  expect(town).toContain('fill="none"')
  expect(town).toContain('stroke="currentColor"')
  expect(town).toContain('stroke-width="2"')
  expect(town).toContain('data-preview-icon="jike-town"')
  expect(town).not.toContain('lucide')

  const notice = renderToStaticMarkup(createElement(JikeNoticeIcon))
  expect(notice).toContain('fill="none"')
  expect(notice).toContain('stroke="currentColor"')
  expect(notice).toContain('stroke-width="2.2"')
  expect(notice).toContain('data-preview-icon="jike-notice"')
  expect(notice).not.toContain('lucide')
})

test('X 底栏首页为实心房屋剪影，门洞镂空', () => {
  const home = renderToStaticMarkup(createElement(XHomeIcon))
  expect(home).toContain('fill="currentColor"')
  expect(home).toContain('fill-rule="evenodd"')
  expect(home).toContain('data-preview-icon="x-home"')
  expect(home).not.toContain('lucide')
})
