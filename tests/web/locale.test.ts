import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, test } from 'vitest'
import { apiText, presentError } from '../../src/locale/apiCopy.ts'
import { localeFromAcceptLanguage } from '../../src/locale.ts'
import { copyEn } from '../../web/src/lib/copy/en.ts'
import { copyZh } from '../../web/src/lib/copy/zh.ts'
import { displayQueueStage, headLockReason, statusLabel } from '../../web/src/lib/labels.ts'
import { localeFromLanguages, resolveLocale } from '../../web/src/lib/locale.tsx'

test('未声明语言时保持中文，声明了语言则含 zh 用中文', () => {
  expect(localeFromAcceptLanguage(undefined)).toBe('zh')
  expect(localeFromAcceptLanguage('')).toBe('zh')
  expect(localeFromAcceptLanguage('zh-CN,en;q=0.8')).toBe('zh')
  expect(localeFromAcceptLanguage('en-US,zh;q=0.5')).toBe('zh')
  expect(localeFromAcceptLanguage('en-US,en;q=0.9')).toBe('en')
  expect(localeFromLanguages(['en-US', 'zh-CN'])).toBe('zh')
  expect(localeFromLanguages(['en-GB'])).toBe('en')
  expect(resolveLocale('system', 'en')).toBe('en')
  expect(resolveLocale('zh', 'en')).toBe('zh')
})

test('界面状态与队列阶段按语言显示，中文队列句保持原样', () => {
  expect(statusLabel('review', 'zh')).toBe('审校')
  expect(statusLabel('published', 'en')).toBe('Published')
  expect(headLockReason('zh').title).toBe(copyZh.headLock.title)
  expect(headLockReason('en').title).toBe(copyEn.headLock.title)
  expect(displayQueueStage('review', 'zh')).toBe('审校')
  expect(displayQueueStage('published', 'en')).toBe('Published')
})

test('错误提示写成一句，结果后面接下一步', () => {
  expect(apiText('zh', 'keyRejected')).toBe('API 密钥验证未通过，请检查后重新填写')
  expect(apiText('zh', 'loadFailed')).toBe('加载失败，请重试')
  expect(apiText('zh', 'generateFailed')).toBe('生成失败，请重试')
  expect(apiText('zh', 'timeout')).toBe('请求超时，请重试')
  expect(apiText('zh', 'deleteFailed')).toBe('删除失败，请重试')
  expect(copyZh.deletePiece.failed).toBe(apiText('zh', 'deleteFailed'))
  expect(copyZh.llm.detail.failedPlain).toBe(apiText('zh', 'loadFailed'))
  expect(copyZh.llm.detail.failed('加载超时')).toBe('加载失败：加载超时，请重试')
})

test('目录里的中文错误句在英文请求下换成同一条英文', () => {
  expect(presentError(apiText('zh', 'saveFailed'), 'zh')).toBe('保存失败，请重试')
  expect(presentError(apiText('zh', 'saveFailed'), 'en')).toBe(apiText('en', 'saveFailed'))
  expect(presentError(apiText('zh', 'fixtureWrite'), 'en')).toBe(apiText('en', 'fixtureWrite'))
  expect(presentError(apiText('zh', 'remoteRequired'), 'en')).toBe(apiText('en', 'remoteRequired'))
  expect(presentError(apiText('zh', 'remoteMissing'), 'en')).toBe(apiText('en', 'remoteMissing'))
  expect(presentError(apiText('zh', 'remoteClearKeyConflict'), 'en')).toBe(apiText('en', 'remoteClearKeyConflict'))
  expect(presentError(apiText('zh', 'remoteSecretMissing'), 'en')).toBe(apiText('en', 'remoteSecretMissing'))
  expect(presentError(apiText('zh', 'remoteNameTooLong'), 'en')).toBe(apiText('en', 'remoteNameTooLong'))
  expect(presentError(apiText('zh', 'remoteModelTooLong'), 'en')).toBe(apiText('en', 'remoteModelTooLong'))
  expect(presentError(apiText('zh', 'remoteInputRequired'), 'en')).toBe(apiText('en', 'remoteInputRequired'))
  expect(presentError(apiText('zh', 'pluginUnknown'), 'en')).toBe(apiText('en', 'pluginUnknown'))
  expect(presentError(apiText('zh', 'temperature'), 'en')).toBe(apiText('en', 'temperature'))
  expect(presentError(apiText('zh', 'maxTokens'), 'en')).toBe(apiText('en', 'maxTokens'))
  expect(presentError(apiText('zh', 'idleMinutes'), 'en')).toBe(apiText('en', 'idleMinutes'))
  expect(presentError(apiText('zh', 'baseUrlProtocol'), 'en')).toBe(apiText('en', 'baseUrlProtocol'))
  expect(presentError(apiText('zh', 'keyringUnavailable'), 'en')).toBe(apiText('en', 'keyringUnavailable'))
  expect(presentError('某条尚未收录的诊断。', 'en')).toBe('某条尚未收录的诊断。')
})

/** 界面源码里留下的中文只允许是注释、词表，或写给模型的固定栏位名。 */
const CANONICAL_CHINESE = new Map<string, string[]>([
  ['lib/copy/en.ts', ['中文', '口径.json', '标杆', '计划.md', '复盘.md']],
  ['lib/labels.ts', ['步骤', '推广/ops.json']],
  ['lib/channelsStats.ts', ['朋友关注', '点赞', '转发', '分享', '喜欢', '爱心', '评论', '赞', '万']],
  ['editor/WechatEditor.tsx', ['标题', '摘要']],
  ['editor/WritePopover.tsx', ['写清楚', '改长短', '改口气', '看位置']],
  ['pages/ArticleBodyFields.tsx', ['段落', '黄砖']],
  [
    'components/LlmFieldWrite.tsx',
    ['从中断处继续写完当前栏位，不要重复已写内容。'],
  ],
])

test('界面源码除词表与模型栏位外不再写死中文', () => {
  const web = join(dirname(fileURLToPath(import.meta.url)), '../../web/src')
  const files = readdirSync(web, { recursive: true, encoding: 'utf8' })
    .filter((name) => name.endsWith('.ts') || name.endsWith('.tsx'))
    .filter((name) => name !== 'lib/copy/zh.ts')
  const leftovers: string[] = []
  for (const file of files) {
    const src = readFileSync(join(web, file), 'utf8')
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/(^|[^:])\/\/.*$/gm, '$1')
    let rest = src
    for (const piece of CANONICAL_CHINESE.get(file) ?? []) rest = rest.replaceAll(piece, '')
    if (/[\u4e00-\u9fff]/.test(rest)) leftovers.push(file)
  }
  expect(leftovers, leftovers.join(', ')).toEqual([])
})
