import { test, expect } from 'vitest';
import { fieldMessages, trialMessages } from '../../src/llm/prompt.ts'
import {
  defaultWriteSchemeIds,
  runnableWriteSchemes,
  writeScheme,
} from '../../src/llm/schemes.ts'

const writer = '你在帮作者优化当前栏位里的中文文案。'
const clarify = writeScheme('clarify')!
const shorten = writeScheme('shorten')!

test('试写只用系统提示词和作者这一句', () => {
  const messages = trialMessages(writer, '用一句话说明本地模型默认不常驻。')
  expect(messages).toEqual([
    { role: 'system', content: writer },
    { role: 'user', content: '用一句话说明本地模型默认不常驻。' },
  ])
})

test('字段提示先放材料，再放当前栏位，方案放在最后', () => {
  expect(clarify).toBeTruthy()
  const messages = fieldMessages({
    writer,
    stage: '定稿',
    field: '段落',
    currentText: '旧句。',
    materials: [{ title: '大纲', text: '先写代价，再写机制。', use: '论证骨架。不要改成别的结构。' }],
    scheme: clarify,
  })
  expect(messages[0]?.role).toBe('system')
  expect(messages[0]?.content).toBe(writer)
  const user = messages[1]?.content ?? ''
  expect(user).toMatch(/<source name="大纲" use="论证骨架。不要改成别的结构。">/)
  expect(user).toMatch(/先写代价，再写机制。/)
  expect(user).toMatch(/<current field="段落" stage="定稿" empty="false">/)
  expect(user.includes('阶段职责')).toBe(false)
  expect(user).toMatch(/这一栏是一段正文：回答一个读者问题/)
  expect(user).toMatch(/旧句。/)
  expect(user).toMatch(/<scheme name="理清">/)
  expect(user).toMatch(/把现有文字理成谁在什么条件下做了什么、结果怎样/)
  expect(user).toMatch(/示例：\n改前：通知成为记录。\n改后：服务端收到通知后，创建一条通知记录。/)
  expect(user).toMatch(/按栏位职责和本次改法修改这一栏/)
  expect(user).toMatch(/只输出这一栏改好的正文/)
  expect(user.indexOf('<source') < user.indexOf('<current')).toBeTruthy()
  expect(user.indexOf('<current') < user.indexOf('<scheme')).toBeTruthy()
  expect(user.indexOf('<scheme') < user.indexOf('只输出这一栏')).toBeTruthy()
  expect(user.includes('【')).toBe(false)
  expect(user.includes('这一格')).toBe(false)
  expect(user.includes('这一处')).toBe(false)
})

test('没有现有文字时按职责起草，不假装已有底稿', () => {
  expect(clarify).toBeTruthy()
  const user = fieldMessages({
    writer,
    stage: '初稿',
    field: '标题',
    currentText: '  ',
    materials: [],
    scheme: clarify,
  })[1]?.content ?? ''
  expect(user).toMatch(/<current field="标题" stage="初稿" empty="true">/)
  expect(user).toMatch(/这一栏是标题：写清对象和本文的判断/)
  expect(user).toMatch(/按栏位职责和本次改法起草/)
  expect(user).toMatch(/这一栏暂无文字/)
  expect(user.includes('<source')).toBe(false)
  expect(user.includes('<request>')).toBe(false)
})

test('有作者要求时按要求和本次改法修改', () => {
  expect(shorten).toBeTruthy()
  const user = fieldMessages({
    writer,
    stage: '定稿',
    field: '判断',
    currentText: '先确认。',
    instruction: '不超过两句，不要改代价行。',
    materials: [],
    scheme: shorten,
  })[1]?.content ?? ''
  expect(user).toMatch(/<request>\n不超过两句，不要改代价行。/)
  expect(user).toMatch(/<scheme name="缩写">/)
  expect(user).toMatch(/按作者要求和本次改法修改这一栏/)
  expect(user.includes('按栏位职责')).toBe(false)
  expect(user).toMatch(/写清条件和结果/)
  expect(user.indexOf('<request>') < user.indexOf('<scheme')).toBeTruthy()
})

test('空栏且有作者要求时按要求和本次改法写', () => {
  expect(clarify).toBeTruthy()
  const user = fieldMessages({
    writer,
    stage: '初稿',
    field: '标题',
    currentText: '',
    instruction: '点明不常驻。',
    materials: [],
    scheme: clarify,
  })[1]?.content ?? ''
  expect(user).toMatch(/按作者要求和本次改法写/)
  expect(user.includes('按栏位职责起草')).toBe(false)
})

test('邻段只作衔接，不让模型重写', () => {
  expect(clarify).toBeTruthy()
  const user = fieldMessages({
    writer,
    stage: '初稿',
    field: '判断',
    currentText: '',
    neighbors: { before: '键盘挡住了输入。', after: '要付的是多一次布局。' },
    materials: [],
    scheme: clarify,
  })[1]?.content ?? ''
  expect(user).toMatch(/<before>\n键盘挡住了输入。/)
  expect(user).toMatch(/<after>\n要付的是多一次布局。/)
  expect(user).toMatch(/source、before、after 保持原样/)
  expect(user.indexOf('<before') < user.indexOf('<current')).toBeTruthy()
})

test('栏位职责只写结构作用，不规定口吻', () => {
  expect(clarify).toBeTruthy()
  const user = fieldMessages({
    writer,
    stage: '定稿',
    field: '标题',
    currentText: '旧题。',
    materials: [],
    scheme: clarify,
  })[1]?.content ?? ''
  expect(user).toMatch(/这一栏是标题：写清对象和本文的判断，判断由正文兑现/)
  expect(user.includes('情绪化反问')).toBe(false)
  expect(user.includes('不煽情')).toBe(false)
})

test('默认只勾理清；空栏时改语病不能写出', () => {
  expect(defaultWriteSchemeIds()).toEqual(['clarify'])
  const copyedit = writeScheme('copyedit')!
  expect(copyedit?.empty ?? '').toMatch(/现在不能选用/)
  expect((copyedit?.empty ?? '').includes('因此浮层仍列出')).toBe(false)
  const empty = runnableWriteSchemes(['clarify', 'copyedit', 'shorten'], '')
  expect(empty.map((row) => row.id)).toEqual(['clarify', 'shorten'])
  const filled = runnableWriteSchemes(['clarify', 'copyedit'], '旧句。')
  expect(filled.map((row) => row.id)).toEqual(['clarify', 'copyedit'])
  expect(runnableWriteSchemes(['clarify', 'shorten'], '').map((row) => row.id)).toEqual(['clarify', 'shorten'])
  expect(runnableWriteSchemes(['clarify'], '旧句。').map((row) => row.id)).toEqual(['clarify'])
})
