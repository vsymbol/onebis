import { test, expect } from 'vitest';
import { chatDeltaParts, createThinkSplitter } from '../../src/llm/stream.ts'

test('把 reasoning_content 和 content 拆开', () => {
  expect(chatDeltaParts({ content: '正文', reasoning_content: '思考' })).toEqual({
    content: '正文',
    reasoning: '思考',
  })
  expect(chatDeltaParts({ reasoning: '另一家' })).toEqual({ content: '', reasoning: '另一家' })
  expect(chatDeltaParts(undefined)).toEqual({ content: '', reasoning: '' })
})

test('流式拆出 think 标签，不把半截标签写进正文', () => {
  const split = createThinkSplitter()
  expect(split.push('先<')).toEqual({ content: '先', reasoning: '' })
  expect(split.push('think>想')).toEqual({ content: '', reasoning: '想' })
  expect(split.push('一想</thin')).toEqual({ content: '', reasoning: '一想' })
  expect(split.push('k>后')).toEqual({ content: '后', reasoning: '' })
  expect(split.flush()).toEqual({ content: '', reasoning: '' })
})

test('结束时把未完成的标签残片交给正文', () => {
  const split = createThinkSplitter()
  expect(split.push('正文<')).toEqual({ content: '正文', reasoning: '' })
  expect(split.flush()).toEqual({ content: '<', reasoning: '' })
})
