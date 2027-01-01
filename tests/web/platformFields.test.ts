import { expect, test } from 'vitest'
import { copyZh } from '../../web/src/lib/copy/zh.ts'
import { groupedPlatformMetaFields } from '../../web/src/lib/platformFields.ts'

function groups(line: string) {
  return groupedPlatformMetaFields(line, copyZh)
}

test('封面单独成组排在标题后，摘要留在正文后，设置字段保持平台定义顺序', () => {
  const sspai = groups('sspai')
  expect(sspai.cover.map((field) => field.key)).toEqual(['coverFile'])
  expect(sspai.summary.map((field) => field.key)).toEqual(['summary'])
  expect(sspai.settings.map((field) => field.key)).toEqual(['tags', 'declaration'])
})

test('各平台设置字段保持平台内容定义里的相对顺序', () => {
  const juejin = groups('juejin')
  expect(juejin.cover.map((field) => field.key)).toEqual(['coverFile'])
  expect(juejin.summary.map((field) => field.key)).toEqual(['summary'])
  expect(juejin.settings.map((field) => field.key)).toEqual(['category', 'tags'])
  const appinn = groups('appinn')
  expect(appinn.cover).toEqual([])
  expect(appinn.summary.map((field) => field.key)).toEqual(['summary'])
  expect(appinn.settings.map((field) => field.key)).toEqual(['category', 'tags', 'websiteUrl', 'price'])
  const v2ex = groups('v2ex')
  expect(v2ex.cover).toEqual([])
  expect(v2ex.summary).toEqual([])
  expect(v2ex.settings.map((field) => field.key)).toEqual(['node'])
  expect(groups('zhihu')).toEqual({ cover: [], summary: [], settings: [] })
})
