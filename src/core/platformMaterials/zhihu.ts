import type { PlatformMaterial } from '../templates.ts'

export const zhihu: PlatformMaterial = {
  positioning: `## 平台自述
知乎是一个以问答为基础的中文互联网内容社区，口号是“有问题，就会有答案”。人们来这里寻找解决方案、做出决定、获得灵感，也在这里享受乐趣。[^1][^2]

## 面向的读者
面向认真思考、真诚分享的用户与创作者。知乎用户在这里分享知识、经验和见解，社区文化强调认真、专业、友善。[^1][^2]

## 来源

[^1]: [知乎 App Store 页](https://apps.apple.com/cn/app/%E7%9F%A5%E4%B9%8E/id432274380)
[^2]: [知乎公司信息（投资者关系）](https://ir.zhihu.com/en/corporate-information/)`,
  rules: `## 发布规格

- 回答、文章、想法等不同内容形态的字数、配图、视频和标签限制以知乎发布页为准；提问应写清具体问题，回答可补充图片、视频与能查证的链接，但不得用于广告导流。[^1]
- 引用数据、研究和他人观点时给出能查证的出处；涉及医疗、法律、投资等专业内容需说明适用条件和限制。[^1]

## 内容红线

- 遵守《知乎社区规范》：禁止违法违规、虚假与误导信息、骚扰与攻击、侵权抄袭、垃圾广告和违规站外导流。[^1]
- 机构或品牌账号需按平台要求完成身份认证；商业合作应主动披露利益相关，未获许可不得发布营销推广或站外导流内容。[^1]
- 不得刷赞、刷反对、批量邀请回答或以营销为目的批量发布问题；平台可按情节取消权重、禁言或封禁账号。[^1]
- 平台支持负责任的 AI 辅助创作，并已完善 AI 生成内容的披露与标识机制；创作者需对发布内容的准确性与质量负责，缺乏事实依据或专业判断的低质 AI 内容会被治理。[^2]

## 审核与分发要点

- 社区以认真、专业、友善为交流原则，不欢迎编造经历、匿名营销软文、刷量水贴、辱骂歧视、性别对立和饭圈引战；违规内容会被删除、限制流通，账号可能被禁言或封禁。[^1]

## 来源

[^1]: [知乎社区规范](https://www.zhihu.com/term/community)
[^2]: [知乎 2026 年中期业绩公告（港交所）](https://www1.hkexnews.hk/listedco/listconews/sehk/2026/0826/2026082600417_c.pdf)`,
  templates: [
    {
      id: 'conclusion-first-answer',
      name: '结论先行回答',
      when: '回答一个具体问题，读者想先看答案再决定要不要读下去',
      format: '800–2500 字；开头 3 行内给结论',
      beats: [
        { label: '结论', text: '一句话回答问题的核心' },
        { label: '理由', text: '3 个理由或证据，逐条列出' },
        { label: '边界', text: '什么情况下不成立、有什么前提' },
        { label: '建议', text: '读者可以照着做的下一步' },
      ],
      style: '认真、专业、友善；先结论后论证',
      avoid: ['长篇铺垫后才给答案', '编造亲身经历', '把观点写成定论'],
      sources: [{ name: '知乎社区规范', url: 'https://www.zhihu.com/term/community' }],
    },
    {
      id: 'first-hand-experience',
      name: '一手经验贴',
      when: '自己做过、踩过坑，能提供可核验的过程与数据',
      format: '1000–2500 字 + 截图或数据',
      beats: [
        { label: '场景', text: '我的背景、起点与目标' },
        { label: '方案', text: '试过哪些办法，为什么选这个' },
        { label: '结果', text: '关键数据、时间线与代价' },
        { label: '踩坑', text: '失败的地方与原因' },
        { label: '适合谁', text: '哪些人可以复用、哪些人不建议' },
      ],
      style: '具体、克制、承认局限；只写真实发生的事',
      avoid: ['夸大结果', '隐藏失败部分', '拿个案当普遍规律'],
      sources: [{ name: '知乎社区规范', url: 'https://www.zhihu.com/term/community' }],
    },
    {
      id: 'concept-explainer',
      name: '概念 / 原理解释',
      when: '解释一个概念、机制或技术原理，帮读者真正理解',
      format: '600–2000 字；需要时配图或类比',
      beats: [
        { label: '定义', text: '一句话说明它是什么、不是什么' },
        { label: '原理', text: '它怎么运作，拆成 2–3 步' },
        { label: '例子', text: '一个日常类比或真实案例' },
        { label: '误区', text: '常见误解与纠正' },
        { label: '延伸', text: '想继续了解看什么' },
      ],
      style: '通俗分层，不堆术语；术语第一次出现就解释',
      avoid: ['复制百科定义', '没有例子只讲抽象概念', '一上来就甩公式'],
      sources: [{ name: '知乎社区规范', url: 'https://www.zhihu.com/term/community' }],
    },
    {
      id: 'comparison-answer',
      name: '对比 / 选型回答',
      when: '读者在两个或多个选项之间犹豫，需要按场景给出建议',
      format: '表格 + 结论，600–2000 字',
      beats: [
        { label: '标准', text: '先列出比较维度与权重' },
        { label: '对比', text: '表格逐项对比，写清依据' },
        { label: '推荐', text: '按场景给结论：谁适合 A、谁适合 B' },
        { label: '提醒', text: '价格、版本、时间等会变化的信息注明日期' },
      ],
      style: '先标准后对比；结论清楚，不各打五十大板',
      avoid: ['没有标准只列参数', '只推一个不分场景', '漏掉价格与限制条件'],
      sources: [{ name: '知乎社区规范', url: 'https://www.zhihu.com/term/community' }],
    },
    {
      id: 'pitfall-review',
      name: '避坑 / 反例复盘',
      when: '分享自己踩过的坑，帮读者避开常见错误',
      format: '800–2000 字；先给错误做法或反例，再给修正方案',
      beats: [
        { label: '反例', text: '一句说清常见的错误做法' },
        { label: '原因', text: '为什么错、会造成什么后果' },
        { label: '修正', text: '正确做法与关键步骤' },
        { label: '边界', text: '什么情况下不适用' },
      ],
      style: '先结论、讲事实和过程；不嘲讽提问者',
      avoid: ['只骂不教', '编造经历或数据', '把个案说成普遍规律'],
      sources: [{ name: '知乎社区规范', url: 'https://www.zhihu.com/term/community' }],
    },
  ],
}