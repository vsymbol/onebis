import type { PlatformMaterial } from '../templates.ts'

export const threads: PlatformMaterial = {
  positioning: `## 平台自述
Threads 是一款以文字对话为核心的社交应用，用户可以通过串文、图片、投票和视频分享想法、参与讨论，并围绕兴趣和当下话题找到社群。[^1]

## 面向的读者
面向希望关注朋友、创作者和社区并参与实时对话的用户，也面向希望与受众保持联系、经营兴趣社群的创作者和社群组织者。[^1]

## 来源

[^1]: [Threads App Store 页](https://apps.apple.com/us/app/threads/id6446901002)`,
  rules: `## 发布规格

- 单条 Threads 文字最多 500 字符；纯文字帖子可附带最多 10,000 字符的文字附件。[^2][^4]
- 轮播帖可包含 2–20 个图片或视频；单条视频最长 5 分钟。[^2]
- 图片支持 JPEG 或 PNG，单张最大 8MB、宽度 320–1440，宽高比不超过 10:1；视频支持 MP4 或 MOV，最大 1GB，推荐 9:16。[^2]
- 每条帖子只能使用 1 个话题标签；纯文本帖可附链接预览卡片。[^2]
- 串文每条独立计数，可连续添加多条。[^1][^2]
- 24 小时内最多发布 250 条帖子（轮播帖按 1 条计）。[^2]

## 内容红线

- 遵守 Meta 社群守则（适用于 Facebook、Instagram、Messenger 与 Threads）：不得发布仇恨言论、骚扰、暴力威胁、虚假身份、侵权或涉及未成年人的不当内容。[^3]
- 不得冒充他人或机构，不得操纵互动或批量发布垃圾内容。[^3]
- 不得侵犯他人著作权或商标权；使用他人内容与图片需确认授权。[^3]
- 由 AI 生成或修改、看起来像真实拍摄的视频或听起来像真实录音的音频，发布前需主动添加 AI 信息标注；普通 AI 图片不强制标注，但平台检测到后可能自动加标，未按要求标注可能受到处罚。[^5]

## 审核与分发要点

- 内容通过关注、推荐、搜索和回复等场景展示；Meta 对 Threads 内容执行统一社群守则并进行审核，违规内容可能被删除或限制展示。[^1][^3]

## 来源

[^1]: [Threads 官网](https://about.threads.com/zh-cn/)
[^2]: [Threads 官方文档：帖子格式](https://developers.facebook.com/docs/threads/posts?locale=zh_CN)
[^3]: [Meta 社群守则](https://transparency.meta.com/zh-cn/policies/community-standards/)
[^4]: [Meta：为 Threads 帖子附加文字，分享更长观点（2025-09-04）](https://about.fb.com/news/2025/09/attach-text-threads-posts-share-longer-perspectives/)
[^5]: [Meta：AI 生成内容如何被识别和标注](https://www.meta.com/help/artificial-intelligence/how-ai-generated-content-is-identified-and-labeled-on-meta/)`,
  templates: [
    {
      id: 'short-opinion',
      name: '观点短帖',
      when: '一句观点、一个观察，想在对话流里听听反馈',
      format: '≤500 字符',
      beats: [
        { label: '观点', text: '一句话说清看法' },
        { label: '解释', text: '2–3 行说明理由或例子' },
        { label: '提问', text: '问读者一个问题，邀请回复' },
      ],
      style: '对话式、友好；像跟朋友说话',
      avoid: ['说教口吻', '一条塞多个观点', '堆表情'],
      sources: [{ name: 'Threads 官方文档：帖子格式', url: 'https://developers.facebook.com/docs/threads/posts?locale=zh_CN' }],
    },
    {
      id: 'thread-series',
      name: '串文',
      when: '把一个方法或过程拆成几条，连续发布',
      format: '1/ 开头 + 2–5 条正文 + 结尾',
      beats: [
        { label: '钩子', text: '1/ 一句话说清这条串文讲什么' },
        { label: '分点', text: '每条一个要点或一步' },
        { label: '结尾', text: '总结或链接' },
      ],
      style: '每条都短；每条能独立成立',
      avoid: ['用悬念拖到最后', '一条塞太多信息', '重复粘贴同一内容'],
      sources: [{ name: 'Threads 官方文档：帖子格式', url: 'https://developers.facebook.com/docs/threads/posts?locale=zh_CN' }],
    },
    {
      id: 'update-post',
      name: '发布 / 进程更新',
      when: '分享新作品、更新或正在做的事',
      format: '1–2 条 + 图/链接',
      beats: [
        { label: '更新', text: '做了什么、改了什么' },
        { label: '意义', text: '为什么值得看一眼' },
        { label: '链接', text: '体验或原文地址' },
      ],
      style: '轻松直接；先放图，再写正文',
      avoid: ['只发“新文章”不解释', '硬广刷屏', '多条链接'],
      sources: [{ name: 'Threads 官方文档：帖子格式', url: 'https://developers.facebook.com/docs/threads/posts?locale=zh_CN' }],
    },
    {
      id: 'question-discussion',
      name: '提问 / 讨论',
      when: '向关注者请教一个具体问题，或抛出一个值得讨论的话题',
      format: '≤500 字符；1 条说清问题，必要时用回复补充背景',
      beats: [
        { label: '问题', text: '一句话把问题问具体' },
        { label: '背景', text: '我的处境、已经试过什么' },
        { label: '邀请', text: '请读者说说自己的做法或看法' },
      ],
      style: '真诚、口语；问题有边界，方便回复',
      avoid: ['没有具体问题的泛泛发问', '引战或拉踩', '用问题给产品硬导流'],
      sources: [{ name: 'Threads 官方文档：帖子格式', url: 'https://developers.facebook.com/docs/threads/posts?locale=zh_CN' }],
    },
    {
      id: 'long-text-attachment',
      name: '长文观点 / 文字附件',
      when: '有完整观点或文章节选，500 字符放不下',
      format: '主帖 ≤500 字符做引子 + 最多 10,000 字符文字附件',
      beats: [
        { label: '引子', text: '一句话说清这篇长文解决什么问题' },
        { label: '附件', text: '分段展开观点、案例或方法' },
        { label: '讨论', text: '文末留一个具体问题，接回复' },
      ],
      style: '开头先给结论；段落短、可扫读；少堆术语',
      avoid: ['把附件当纯广告', '整篇复制无删节', '只贴链接不给引子'],
      sources: [
        { name: 'Threads 官方文档：帖子格式', url: 'https://developers.facebook.com/docs/threads/posts?locale=zh_CN' },
        { name: 'Meta：为 Threads 帖子附加文字（2025-09-04）', url: 'https://about.fb.com/news/2025/09/attach-text-threads-posts-share-longer-perspectives/' },
      ],
    },
  ],
}