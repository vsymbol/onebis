// @vitest-environment happy-dom
import { render } from '@testing-library/react'
import { describe, expect, test } from 'vitest'
import { PREVIEW_ROLE } from '../../src/core/preview.ts'
import { FIELD_ANCHOR } from '../../web/src/desk/outline.ts'
import { VideoDescription } from '../../web/src/pages/DouyinDesk.tsx'

function renderDescription(overrides: Partial<Parameters<typeof VideoDescription>[0]> = {}) {
  const props = {
    captionText: '带上相机记录秋天。',
    topics: ['效率', '手账'],
    ...overrides,
  }
  const { container } = render(<VideoDescription {...props} />)
  return container.querySelector<HTMLParagraphElement>('.film-phone-desc')
}

describe('视频描述', () => {
  test('发布说明与连写话题排进同一个段落，锚点一一对应', () => {
    const desc = renderDescription()
    if (!desc) throw new Error('缺少视频号描述段落')

    expect(desc.textContent).toBe('带上相机记录秋天。#效率#手账')
    const meta = desc.querySelector('.film-phone-meta')
    const topics = desc.querySelector('.preview-topics')
    expect(meta?.textContent).toBe('带上相机记录秋天。')
    expect(topics?.textContent).toBe('#效率#手账')
    expect(meta?.getAttribute('data-preview')).toBe(FIELD_ANCHOR.caption)
    expect(meta?.getAttribute('data-preview-role')).toBe(PREVIEW_ROLE.body)
    expect(topics?.getAttribute('data-preview')).toBe(FIELD_ANCHOR.topics)
  })

  test('只写发布说明时显示发布说明，不补标题占位', () => {
    const desc = renderDescription({ topics: [] })
    if (!desc) throw new Error('缺少视频号描述段落')

    expect(desc.textContent).toBe('带上相机记录秋天。')
    expect(desc.querySelector('.film-phone-title')).toBeNull()
    expect(desc.querySelector('.film-phone-meta')?.textContent).toBe('带上相机记录秋天。')
    expect(desc.querySelector('.preview-topics')).toBeNull()
  })

  test('发布说明为空时只显示话题', () => {
    const desc = renderDescription({ captionText: '', topics: ['效率', '手账', '手作'] })
    if (!desc) throw new Error('缺少视频号描述段落')

    expect(desc.textContent).toBe('#效率#手账#手作')
    expect(desc.querySelector('.film-phone-meta')).toBeNull()
    expect(desc.querySelector('.preview-topics')?.textContent).toBe('#效率#手账#手作')
  })

  test('发布说明与话题都为空时整段省略', () => {
    expect(renderDescription({ captionText: '', topics: [] })).toBeNull()
  })
})
