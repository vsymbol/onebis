import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { test, expect } from 'vitest'
import { MarkedField, markSpans } from '../../web/src/editor/MarkedField.tsx'

test('未改的句子有虚线，改一个字后虚线消失', () => {
  expect(markSpans('甲。乙。', ['乙。'])).toEqual([
    { text: '甲。', gen: false },
    { text: '乙。', gen: true },
  ])
  const html = renderToStaticMarkup(createElement(MarkedField, { value: '甲。乙。', generated: ['乙。'], readOnly: true }))
  expect(html).toContain('class="gen"')
  expect(html).toContain('乙。')
  const edited = renderToStaticMarkup(createElement(MarkedField, { value: '甲。乙改。', generated: ['乙。'], readOnly: true }))
  expect(edited).not.toContain('class="gen"')
})
