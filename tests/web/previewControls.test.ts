// @vitest-environment happy-dom
import { createElement } from 'react'
import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, test } from 'vitest'
import { LocaleProvider } from '../../web/src/lib/locale.tsx'
import { PreviewFollowButton, PreviewInteractionProvider } from '../../web/src/editor/PreviewControls.tsx'

function followButtons(resetKey = '') {
  return createElement(LocaleProvider, null,
    createElement(PreviewInteractionProvider, {
      resetKey,
      children: [
        createElement(PreviewFollowButton, { key: 'author', labels: { follow: '关注作者', following: '已关注作者' } }),
        createElement(PreviewFollowButton, {
          key: 'node',
          action: 'v2ex-node-subscribe',
          labels: { follow: '订阅', following: '已订阅' },
        }),
      ],
    }),
  )
}

describe('PreviewFollowButton', () => {
  test('作者关注与节点订阅分别保存选中状态', () => {
    const { rerender } = render(followButtons())
    const author = screen.getByRole('button', { name: '关注作者' })
    const node = screen.getByRole('button', { name: '订阅' })

    fireEvent.click(node)
    expect(node.getAttribute('aria-pressed')).toBe('true')
    expect(author.getAttribute('aria-pressed')).toBe('false')

    fireEvent.click(author)
    expect(author.getAttribute('aria-pressed')).toBe('true')
    expect(node.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(author)
    expect(author.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(author)
    expect(author.getAttribute('aria-pressed')).toBe('true')

    fireEvent.click(node)
    expect(node.getAttribute('aria-pressed')).toBe('false')
    expect(author.getAttribute('aria-pressed')).toBe('true')

    rerender(followButtons('another-draft'))
    expect(author.getAttribute('aria-pressed')).toBe('false')
    expect(node.getAttribute('aria-pressed')).toBe('false')
  })
})
