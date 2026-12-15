import { expect, test } from 'vitest'
import { imageStatus, postStatus, textStatus, videoStatus } from '../../web/src/components/ManuscriptStatus.tsx'
import { copyZh } from '../../web/src/lib/copy/zh.ts'
import {
  measuredSeconds,
  readingMinutes,
  spokenSeconds,
  voiceoverChars,
} from '../../web/src/lib/manuscriptStatus.ts'

test('阅读时长按 300 字一分钟，没有字时不估算', () => {
  expect(readingMinutes(0)).toBeNull()
  expect(readingMinutes(1)).toBe(1)
  expect(readingMinutes(149)).toBe(1)
  expect(readingMinutes(150)).toBe(1)
  expect(readingMinutes(300)).toBe(1)
  expect(readingMinutes(450)).toBe(2)
})

test('口播先数分镜里的台词，空白不计；台词都空时改用脚本', () => {
  expect(voiceoverChars('脚本四个字。', ['  甲 乙  ', ''])).toBe(2)
  expect(voiceoverChars('脚本四个字。', ['', '   '])).toBe(6)
  expect(spokenSeconds(0)).toBeNull()
  expect(spokenSeconds(1)).toBe(1)
  expect(spokenSeconds(4)).toBe(1)
  expect(spokenSeconds(6)).toBe(2)
})

test('成片时长四舍五入，0 和无效值不算已登记', () => {
  expect(measuredSeconds(null)).toBeNull()
  expect(measuredSeconds(0)).toBeNull()
  expect(measuredSeconds(Number.NaN)).toBeNull()
  expect(measuredSeconds(0.4)).toBeNull()
  expect(measuredSeconds(72.4)).toBe(72)
})

test('文本状态只写总字数，有正文时再写阅读时长', () => {
  expect(textStatus(copyZh, 0).map((segment) => segment.text)).toEqual(['0 字'])
  expect(textStatus(copyZh, 1889).map((segment) => segment.text)).toEqual(['1,889 字', '约 6 分钟'])
})

test('动态状态只写字符数和已有配图，不估算阅读时长', () => {
  expect(postStatus(copyZh, 48).map((segment) => segment.text)).toEqual(['48 字'])
  expect(postStatus(copyZh, 48, 2).map((segment) => segment.text)).toEqual(['48 字', '图片 2'])
})

test('图片状态写张数、正文和话题，贴图不写话题，超限单独标出', () => {
  const note = imageStatus(copyZh, {
    images: 3,
    imagesMax: 9,
    body: 320,
    bodyMax: 1000,
    topics: 2,
    topicsMax: 5,
  })
  expect(note.map((segment) => segment.text)).toEqual(['图片 3 / 9', '正文 320 / 1,000 字', '话题 2 / 5'])
  expect(note.every((segment) => !segment.over)).toBe(true)

  const pic = imageStatus(copyZh, { images: 10, imagesMax: 9, body: 1001, bodyMax: 1000, topicsMax: 0 })
  expect(pic.map((segment) => segment.text)).toEqual(['图片 10 / 9', '正文 1,001 / 1,000 字'])
  expect(pic.map((segment) => segment.over)).toEqual([true, true])
})

test('视频状态只统计发布说明，不使用口播和分镜', () => {
  const normal = videoStatus(copyZh, { caption: 12, captionMax: 1000 })
  expect(normal.map((segment) => segment.text)).toEqual(['发布说明 12 / 1,000 字'])

  const over = videoStatus(copyZh, { caption: 1001, captionMax: 1000 })
  expect(over.map((segment) => segment.text)).toEqual(['发布说明 1,001 / 1,000 字'])
  expect(over[0]?.over).toBe(true)
})
