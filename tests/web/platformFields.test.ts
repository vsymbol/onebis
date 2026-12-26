import { expect, test } from 'vitest'
import { copyZh } from '../../web/src/lib/copy/zh.ts'
import { groupedPlatformFields, platformFields } from '../../web/src/lib/platformFields.ts'

function groups(line: string) {
  const fields = platformFields(line, copyZh).filter((field) => field.key !== 'title')
  return groupedPlatformFields(fields)
}

test('摘要与封面固定排在正文之后，不跟随平台字段原始顺序', () => {
  const sspai = groups('sspai')
  expect(sspai.presentation.map((field) => field.key)).toEqual(['summary', 'coverFile'])
  expect(sspai.settings.map((field) => field.key)).toEqual(['tags', 'declaration'])
})

test('各平台设置字段保持平台内容定义里的相对顺序', () => {
  expect(groups('juejin').settings.map((field) => field.key)).toEqual(['category', 'tags'])
  expect(groups('juejin').presentation.map((field) => field.key)).toEqual(['summary', 'coverFile'])
  expect(groups('appinn').settings.map((field) => field.key)).toEqual(['category', 'tags', 'websiteUrl', 'price'])
  expect(groups('appinn').presentation.map((field) => field.key)).toEqual(['summary'])
  expect(groups('v2ex').settings.map((field) => field.key)).toEqual(['node'])
  expect(groups('v2ex').presentation).toEqual([])
  expect(groups('zhihu')).toEqual({ presentation: [], settings: [] })
})