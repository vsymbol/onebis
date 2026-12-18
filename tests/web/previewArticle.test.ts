// @vitest-environment happy-dom
import { describe, expect, test } from 'vitest'
import { patchPreviewBody, type PreviewBodyBlock } from '../../web/src/editor/PreviewArticle.tsx'
import { renderStudioBlockEntries, type Block } from '../../src/core/blocks.ts'

const block = (key: string, html: string): PreviewBodyBlock => ({ key, html })
const root = (html = '') => {
  const element = document.createElement('div')
  element.innerHTML = html
  return element
}

describe('patchPreviewBody', () => {
  test('只替换内容变化的块，未改动的兄弟节点保留', () => {
    const element = root()
    patchPreviewBody(element, [
      block('a', '<p data-preview="0">甲</p>'),
      block('b', '<p data-preview="1">乙</p>'),
      block('c', '<p data-preview="2">丙</p>'),
    ])
    const [first, second, third] = Array.from(element.children)
    patchPreviewBody(element, [
      block('a', '<p data-preview="0">甲</p>'),
      block('b', '<p data-preview="1">乙改</p><p>乙续行</p>'),
      block('c', '<p data-preview="2">丙</p>'),
    ])
    expect(element.children[0]).toBe(first)
    expect(element.children[1]).not.toBe(second)
    expect(element.children[3]).toBe(third)
    expect(Array.from(element.children).map((node) => node.outerHTML)).toEqual([
      '<p data-preview="0">甲</p>',
      '<p data-preview="1">乙改</p>',
      '<p>乙续行</p>',
      '<p data-preview="2">丙</p>',
    ])
  })

  test('段内换行导致顶层节点增减时，后续块节点不被顺移替换', () => {
    const element = root()
    patchPreviewBody(element, [
      block('a', '<p data-preview="0">第一段</p>'),
      block('b', '<p data-preview="1">第二段</p>'),
      block('c', '<p data-preview="2">第三段</p>'),
    ])
    const second = element.children[1]
    const third = element.children[2]
    patchPreviewBody(element, [
      block('a', '<p data-preview="0">第一段</p><p>续行</p>'),
      block('b', '<p data-preview="1">第二段</p>'),
      block('c', '<p data-preview="2">第三段</p>'),
    ])
    expect(element.children[2]).toBe(second)
    expect(element.children[3]).toBe(third)
    expect(element.children.length).toBe(4)
  })

  test('块重排与删除移动原节点，不变块仍是同一 DOM 节点', () => {
    const element = root()
    patchPreviewBody(element, [block('a', '<p>甲</p>'), block('b', '<p>乙</p>'), block('c', '<p>丙</p>')])
    const [first, second, third] = Array.from(element.children)
    patchPreviewBody(element, [block('c', '<p>丙</p>'), block('a', '<p>甲</p>')])
    expect(Array.from(element.children)).toEqual([third, first])
    patchPreviewBody(element, [block('b', '<p>乙</p>'), block('c', '<p>丙</p>')])
    expect(Array.from(element.children)).toEqual([second, third])
  })

  test('代码块未改内容时保留展开状态与按钮文案', () => {
    const blocks: Block[] = [
      { type: 'paragraph', text: '第一段' },
      { type: 'code', text: 'const a = 1\nconst b = 2\nconst c = 3\nconst d = 4\nconst e = 5\nconst f = 6\nconst g = 7\nconst h = 8\nconst i = 9', language: 'js' },
      { type: 'paragraph', text: '第三段' },
    ]
    const entries = renderStudioBlockEntries(blocks, 'a')
    const element = root()
    patchPreviewBody(element, entries.map((entry, index) => block(`k${index}`, entry.html)))
    const code = element.querySelector('.code-block') as HTMLElement
    code.classList.add('is-expanded')
    const button = code.querySelector('button') as HTMLButtonElement
    button.textContent = '收起'
    const changed = [{ type: 'paragraph', text: '第一段改' }, blocks[1], blocks[2]] as Block[]
    const next = renderStudioBlockEntries(changed, 'a')
    patchPreviewBody(element, next.map((entry, index) => block(`k${index}`, entry.html)))
    expect(element.querySelector('.code-block')).toBe(code)
    expect(element.querySelector('.code-block')?.classList.contains('is-expanded')).toBe(true)
    expect(element.querySelector('.code-block button')?.textContent).toBe('收起')
  })

  test('空列表会清空正文节点', () => {
    const element = root('<p>甲</p><p>乙</p>')
    patchPreviewBody(element, [])
    expect(element.childNodes.length).toBe(0)
  })
})
