import type { PlatformMaterial } from '../templates.ts'

export const bluesky: PlatformMaterial = {
  positioning: `## 平台自述
Bluesky 把自身称为“社交互联网”，希望把社交网络建立在开放协议之上，让用户可以选择自己的时间线、信息流和审核方式，也让创作者和开发者不依附于单一平台。[^1]

## 面向的读者
面向想找到自己社群、按自己的方式浏览信息的用户，也面向希望拥有独立受众的创作者和在开放生态中开发应用的开发者。[^1]

## 来源

[^1]: [Bluesky 官方介绍](https://bsky.social/about)`,
  rules: `## 发布规格

- 单帖最多 300 个字符，表情和组合字符按 1 个字符计；最多 4 张图片；视频最长 10 分钟、文件不超过 300MB（以客户端为准）。[^1][^4]
- 媒体附件不计入文字字符数；链接可附带卡片。[^1]
- 账号需年满 13 周岁并符合所在地最低年龄。[^2][^3]
- 账号可用自定义域名作为用户名，通过 DNS 或 HTTPS 验证身份。[^1]

## 内容红线

- 遵守 Bluesky 社区准则：不得发布仇恨言论、骚扰、暴力威胁、涉及未成年人的性内容、非法内容、垃圾信息、冒充或侵权内容。[^2]
- 成人内容可发布，但需清晰标注并设置年龄限制；未经同意不得发布他人私密影像或合成内容。[^2]
- 商业合作、赞助内容和广告需明确标明；不得买卖、共享账号或伪造认证状态。[^2]
- 不得批量注册、刷互动或操纵信息流；使用自动化工具需遵守平台规则。[^2]
- 引用与转载需确认授权，不得侵犯他人著作权。[^2]

## 审核与分发要点

- 内容经由关注、回复、转发及自定义信息流分发；Discover 信息流使用推荐算法，可在设置中关闭，也可安装第三方信息流。[^3]
- 平台提供举报与审核服务，用户可自行选择信息流和审核方式。[^1][^2]
- 违规内容会被移除、屏蔽或修改，账号可能被限制或停用；可在收到处理通知后两周内申诉。[^3]

## 来源

[^1]: [Bluesky FAQ](https://bsky.social/about/support/faq)
[^2]: [Bluesky 社区准则](https://bsky.social/about/support/community-guidelines)
[^3]: [Bluesky 服务条款](https://bsky.social/about/support/tos)
[^4]: [Bluesky 支持 10 分钟视频与 300MB 文件（TechCrunch，2026-08-26）](https://techcrunch.com/2026/08/26/bluesky-now-lets-you-upload-10-minute-long-videos/)`,
  templates: [
    {
      id: 'single-post',
      name: '单帖发现',
      when: '一条结论、一个发现或一个资源，单帖说完',
      format: '≤300 字符',
      beats: [
        { label: '结论', text: '一句话说清发现或判断' },
        { label: '细节', text: '一个证据、数字或例子' },
        { label: '链接', text: '原文或出处链接' },
      ],
      style: '简洁、直接、准确',
      avoid: ['无出处断言', '一条塞多个主题', '标题党钩子'],
      sources: [{ name: 'Bluesky FAQ', url: 'https://bsky.social/about/support/faq' }],
    },
    {
      id: 'thread',
      name: '线程',
      when: '把一个过程或观点拆成几条连续发',
      format: '1/n 开头 + 2–5 条 + 出处',
      beats: [
        { label: '开头', text: '1/n 说清主题' },
        { label: '要点', text: '每条一个要点' },
        { label: '出处', text: '总结 + 原文链接' },
      ],
      style: '每条可独立阅读；不绕弯',
      avoid: ['拖悬念', '重复内容', '刷屏'],
      sources: [{ name: 'Bluesky FAQ', url: 'https://bsky.social/about/support/faq' }],
    },
    {
      id: 'link-share',
      name: '图文 / 链接分享',
      when: '分享一篇文章、工具或图片，告诉读者为什么值得看',
      format: '≤300 字符 + 链接卡片或 1–4 张图',
      beats: [
        { label: '为什么', text: '为什么值得看，一句话' },
        { label: '要点', text: '2–3 个关键点' },
        { label: '原文', text: '链接' },
      ],
      style: '先说价值再给链接；不复制全文',
      avoid: ['只贴链接', '重复转载', '带跟踪参数的长链接'],
      sources: [{ name: 'Bluesky FAQ', url: 'https://bsky.social/about/support/faq' }],
    },
    {
      id: 'question-discussion',
      name: '提问 / 讨论',
      when: '向时间线里的同好请教一个具体问题，或发起轻量讨论',
      format: '≤300 字符；问题 + 必要背景，回答多时用线程补充',
      beats: [
        { label: '问题', text: '一句话把问题问具体' },
        { label: '背景', text: '我的处境、已经试过什么' },
        { label: '邀请', text: '请读者说说自己的做法或看法' },
      ],
      style: '具体、友好、一次问一件事',
      avoid: ['问题太宽泛', '引战或拉踩', '只发链接不说话'],
      sources: [
        { name: 'Bluesky FAQ', url: 'https://bsky.social/about/support/faq' },
        { name: 'Bluesky 社区准则', url: 'https://bsky.social/about/support/community-guidelines' },
      ],
    },
  ],
}