import { test, expect } from 'vitest';
import { lintArticle, lintBannedTerms, registerWordlistRules } from '../../src/core/lint.ts'

test('微信号话术硬失败', () => {
  const r = lintArticle('有问题加我微信 abcde')
  expect(r.issues.some((i) => i.code === 'wechat-contact')).toBeTruthy()
})

test('立即下载硬失败', () => {
  const r = lintArticle('请立即下载例记')
  expect(r.issues.some((i) => i.code === 'download-cta')).toBeTruthy()
})

test('限时下载硬失败', () => {
  expect(lintArticle('限时下载领取资料').issues.some((i) => i.code === 'download-cta')).toBeTruthy()
})

test('产品名单独出现可以通过', () => {
  expect(lintArticle('正在做的应用叫例记，这里不放链接。').ok).toBe(true)
})

test('疑似密钥硬失败', () => {
  expect(
    lintArticle('sk-abc1234567890').issues.some((i) => i.code === 'secret-shape')
  ).toBeTruthy()
})

test('二维码领取硬失败', () => {
  expect(lintArticle('扫二维码领取资料').issues.some((i) => i.code === 'qr-lead')).toBeTruthy()
})

test('干净样稿通过', () => {
  const r = lintArticle('切到后台，不是退出。还在听的语音不要停。')
  expect(r.ok).toBe(true)
})

test('banned-terms：干净文本通过', () => {
  const r = lintBannedTerms('当场能说出口的第一句话，支撑要点与风险边界。')
  expect(r.ok).toBe(true)
})

test('banned-terms：品牌档位规则经词表注册合并，code 不与引擎重复', () => {
  registerWordlistRules([
    { code: 'banned-demo-brand', message: '示例词表规则。', re: /交给例记/ },
  ])
  const r = lintBannedTerms('把这条交给例记做质量分析')
  expect(r.ok).toBe(false)
  expect(r.issues.some((i) => i.code === 'banned-demo-brand' && i.re === '交给例记')).toBe(true)
  expect(() =>
    registerWordlistRules([{ code: 'banned-jargon-funeng', message: '重复 code', re: /赋能/ }]),
  ).toThrow(/重复/)
})

test('banned-terms：含“对齐价值”硬失败', () => {
  const r = lintBannedTerms('守住底线、对齐价值')
  expect(r.ok).toBe(false)
  expect(r.issues.some((i) => i.code === 'banned-jargon-align')).toBeTruthy()
})

test('banned-terms：含“求共识”硬失败', () => {
  const r = lintBannedTerms('偏协作求共识')
  expect(r.ok).toBe(false)
  expect(r.issues.some((i) => i.code === 'banned-jargon-consensus')).toBeTruthy()
})

test('banned-terms：含“硬刚”硬失败', () => {
  const r = lintBannedTerms('维权式硬刚输赢')
  expect(r.ok).toBe(false)
  expect(r.issues.some((i) => i.code === 'banned-jargon-hard-fight')).toBeTruthy()
})

test('banned-terms：含“联系支持”硬失败', () => {
  const r = lintBannedTerms('如有疑问请联系支持')
  expect(r.ok).toBe(false)
  expect(r.issues.some((i) => i.code === 'banned-translation-support')).toBeTruthy()
})

test('banned-terms：含英文 magically 硬失败', () => {
  const r = lintBannedTerms('不会 magically 带来流量')
  expect(r.ok).toBe(false)
  expect(r.issues.some((i) => i.code === 'banned-english-magically')).toBeTruthy()
})

test('banned-terms：提示词组装直译硬失败', () => {
  const r = lintBannedTerms('有内容才挂，剔与本题相同条目')
  expect(r.ok).toBe(false)
  expect(r.issues.some((i) => i.code === 'banned-translation-attach')).toBeTruthy()
  expect(lintBannedTerms('有内容才注入，去掉与本题相同的条目').ok).toBe(true)
})
