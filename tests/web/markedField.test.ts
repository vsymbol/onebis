// @vitest-environment happy-dom
import { createElement, useState } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, test, expect } from 'vitest'
import { MarkedField, markSpans } from '../../web/src/editor/MarkedField.tsx'

afterEach(cleanup)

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

test('输入时不重写默认值，外部替换仍同步正文', () => {
  let setValue: (next: string) => void = () => {}
  function Harness() {
    const [value, update] = useState('甲')
    setValue = update
    return createElement(MarkedField, { value, onChange: (event) => update((event.target as HTMLTextAreaElement).value) })
  }
  render(createElement(Harness))
  const field = screen.getByRole('textbox') as HTMLTextAreaElement
  const defaultValue = field.defaultValue
  fireEvent.input(field, { target: { value: '甲乙' } })
  expect(field.value).toBe('甲乙')
  expect(field.defaultValue).toBe(defaultValue)

  act(() => setValue('外部替换'))
  expect(field.value).toBe('外部替换')
  expect(field.defaultValue).toBe(defaultValue)
})

test('父组件拒收或归一化输入时，绘制前写回受控值', () => {
  function Harness() {
    const [value, update] = useState('甲')
    return createElement(MarkedField, {
      value,
      onChange: (event) => update((event.target as HTMLTextAreaElement).value.replaceAll('\n', '')),
    })
  }
  render(createElement(Harness))
  const field = screen.getByRole('textbox') as HTMLTextAreaElement
  fireEvent.input(field, { target: { value: '乙' } })
  expect(field.value).toBe('乙')
  fireEvent.input(field, { target: { value: '乙\n丙' } })
  expect(field.value).toBe('乙丙')
})

test('父组件拒收输入且值没有变化时，也会把 DOM 写回原值', () => {
  function Harness() {
    const [value] = useState('甲')
    return createElement(MarkedField, { value, onChange: () => {} })
  }
  render(createElement(Harness))
  const field = screen.getByRole('textbox') as HTMLTextAreaElement
  fireEvent.input(field, { target: { value: '乙' } })
  expect(field.value).toBe('甲')
})

test('输入法组合期间不抢写 DOM，组合结束后再同步受控值', () => {
  function Harness() {
    const [value, update] = useState('a')
    return createElement(MarkedField, {
      value,
      onChange: (event) => update((event.target as HTMLTextAreaElement).value.toUpperCase()),
    })
  }
  render(createElement(Harness))
  const field = screen.getByRole('textbox') as HTMLTextAreaElement
  fireEvent.compositionStart(field)
  fireEvent.input(field, { target: { value: 'ab' } })
  expect(field.value).toBe('ab')
  fireEvent.compositionEnd(field)
  expect(field.value).toBe('AB')
})

test('外部替换正文时尽量保住光标位置', () => {
  let setValue: (next: string) => void = () => {}
  function Harness() {
    const [value, update] = useState('甲乙丙')
    setValue = update
    return createElement(MarkedField, { value, onChange: (event) => update((event.target as HTMLTextAreaElement).value) })
  }
  render(createElement(Harness))
  const field = screen.getByRole('textbox') as HTMLTextAreaElement
  field.focus()
  field.setSelectionRange(1, 2)
  act(() => setValue('外部替换'))
  expect(field.value).toBe('外部替换')
  expect([field.selectionStart, field.selectionEnd]).toEqual([1, 2])
})
