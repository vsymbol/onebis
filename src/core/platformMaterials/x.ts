import type { PlatformMaterial } from '../templates.ts'

export const x: PlatformMaterial = {
  positioning: `## 平台自述
X 是一个帮助用户实时关注突发新闻、直播事件和热门话题的社交媒体应用，也是用户发布观点、视频和直播，让更多人听到自己的地方。[^1]

## 面向的读者
面向想实时关注新闻和直播事件的人，体育、科技、音乐等领域的爱好者，以及围绕游戏、娱乐、创业和科技等话题创作内容、建立社群的创作者、播客主和发起人。[^1]

## 来源

[^1]: [X App Store 页](https://apps.apple.com/us/app/x/id333903271)`,
  rules: `## 发布规格

- 普通帖子最多 280 个加权字符：中日韩字符按 2 计，网页链接统一按 23 个字符计，图片、视频和投票等媒体附件不计入字符数。[^2]
- 线程中的每条帖子都单独受 280 加权字符限制；视频时长、画质和图片数量以 X 发布页为准。[^2]

## 内容红线

- 遵守 X 规则：不得发布暴力威胁、仇恨言论、骚扰、虐待、涉及未成年人的性内容、非法商品或服务、侵犯隐私与版权的内容。[^1]
- 不得操纵平台、批量注册或自动化发布垃圾信息、刷互动、冒充他人或机构。[^1]
- 成人裸露或性行为内容须经同意制作和传播并正确标注，不得放在头像或横幅等显著位置。[^3]
- 转载他人内容与图片需注明来源并确认授权。[^1]
- 参与创作者收益分享计划时，发布涉及武装冲突的 AI 生成视频必须明确标注由 AI 生成；未标注首次暂停收益 90 天，重复违规永久移出该计划。[^4]
- 不得发布被显著篡改、合成或脱离语境，可能误导公众并造成伤害的媒体内容；平台会对能可靠判断的误导媒体加标或处理。[^5]

## 审核与分发要点

- 帖子会出现在关注者的时间线，也可能经转发、推荐和搜索被更多人看到。[^1]
- 违规内容可能被删除或限制可见，账号可能被限制功能或封禁。[^1]

## 来源

[^1]: [X 规则与政策](https://help.x.com/en/rules-and-policies)
[^2]: [X 官方开发文档：字符计数](https://docs.x.com/x-api/fundamentals/counting-characters)
[^3]: [X 成人内容政策更新报道（Variety，2024-06）](https://variety.com/2024/digital/news/x-twitter-porn-policy-update-1236023536/)
[^4]: [X 要求收益分享创作者标注武装冲突 AI 视频（Engadget，2026-03-03）](https://www.engadget.com/social-media/x-to-require-ai-labels-on-armed-conflict-videos-from-paid-creators-citing-times-of-war-183631400.html)
[^5]: [X 合成与篡改媒体政策（X 向爱尔兰议会提交的书面说明，2026-05-13）](https://data.oireachtas.ie/ie/oireachtas/committee/dail/34/joint_committee_on_arts_media_communications_culture_and_sport/submissions/2026/2026-05-13_submission-x_en.pdf)`,
  templates: [
    {
      id: 'single-insight',
      name: '单条观点 / 发现',
      when: '一个观点、一个发现或一个判断，一条说完',
      format: '≤280 加权字符（约 140 汉字）；链接按 23 计',
      beats: [
        { label: '主张', text: '一句话说清观点' },
        { label: '证据', text: '一个例子、数据或对比' },
        { label: '延伸', text: '一句补充或留给读者的问题' },
      ],
      style: '短句、具体、少废话；不堆 hashtag 和 emoji',
      avoid: ['一条塞多个观点', '无来源的断言', '标题党式钩子'],
      sources: [{ name: 'X 官方开发文档：字符计数', url: 'https://docs.x.com/x-api/fundamentals/counting-characters' }],
    },
    {
      id: 'thread',
      name: '线程 / 步骤拆解',
      when: '把一个过程、方法或事件拆成多条，带读者一步步看完',
      format: '1 条开头 + 3–7 条正文 + 1 条结尾；每条独立可读',
      beats: [
        { label: '钩子', text: '1/ 直接说清这条线程讲什么' },
        { label: '分点', text: '从 2/ 到 N/，每条一个要点 + 证据' },
        { label: '结尾', text: '总结 + 链接或下一步' },
      ],
      style: '每条能单独成立；少用“必看”“炸裂”',
      avoid: ['用悬念吊胃口却无内容', '一条信息量过载', '结尾硬导流'],
      sources: [{ name: 'X 规则与政策', url: 'https://help.x.com/en/rules-and-policies' }],
    },
    {
      id: 'shipping-update',
      name: '发布 / 进展更新',
      when: '发布新东西或同步项目进展，让关注者知道发生了什么',
      format: '1–2 条 + 截图或链接',
      beats: [
        { label: '做了什么', text: '一句话说清更新内容' },
        { label: '为什么重要', text: '对谁有用、解决什么' },
        { label: '链接', text: '原文或体验地址' },
      ],
      style: '直接给成品与链接；少客套',
      avoid: ['只发“来了”不给内容', '隐藏价格或限制', '重复刷屏'],
      sources: [{ name: 'X 规则与政策', url: 'https://help.x.com/en/rules-and-policies' }],
    },
  ],
}