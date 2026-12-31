import type { PlatformMaterial } from '../templates.ts'

export const mastodon: PlatformMaterial = {
  positioning: `## 平台自述
Mastodon 是一个去中心化、开源、非营利的社交网络。每个服务器都是独立实体，可以彼此互通组成联邦宇宙；时间线按时间顺序显示，不插入算法推荐或广告。[^1]

## 面向的读者
面向希望自己掌控关注关系和时间线、加入自己认同规则的服务器或自行运营实例的用户，也面向用文字、图片、音频、视频和播客分享作品的创作者与社区。[^1][^2]

## 来源

[^1]: [Mastodon 官方网站](https://joinmastodon.org/)
[^2]: [Mastodon 官方文档（中文）](https://docs.joinmastodon.org/zh-cn/)`,
  rules: `## 发布规格

- 默认每条 500 字符，最多 4 个媒体附件；链接无论长短按 23 个字符计（以所在实例设置为准）。[^3]
- 可附最多 4 张图片（PNG、JPG、HEIF、WEBP、AVIF，单张最大 16MB）、1 个视频（MP4、M4V、MOV、WebM，最大 99MB）或 1 个音频文件；投票最多 4 个选项、每个选项最多 25 字符，投票不能同时附加图片或视频。[^3]
- 发布时通常可选择公开、静默公开、仅关注者或私信提及等可见范围（以所在实例用词为准）；长文可拆成串文，内容警告（CW）可折叠长文、剧透或敏感话题，敏感媒体可同时标记为敏感。[^3]
- 自动化或机器人账号可在资料中开启机器人标志，让读者知道账号可能自动发布且未必有人值守；是否强制以所在实例规则为准。[^4]
- 给媒体添加替代文本（ALT）可方便使用屏幕阅读器的用户理解画面，也可设置预览缩略图的焦点位置。[^3]

## 内容红线

- 各实例可自行设定额外管理政策，例如要求对潜在敏感内容打上标签；发布前先阅读所在实例规则。[^1]
- 加入官方推荐列表的实例须遵守《服务器公约》（Server Covenant），承诺积极处理并反对仇恨言论、每日备份、至少一名应急管理员，并在关站前至少 3 个月公告。[^1][^2]

## 审核与分发要点

- 公开嘟文会进入公共时间线并可被转发到其他实例，标签和搜索帮助发现内容；其他可见范围的读者由发布时选择的可见性决定。[^3]

## 来源

[^1]: [Mastodon 官方文档（中文）](https://docs.joinmastodon.org/zh-cn/)
[^2]: [Mastodon 服务器公约（Server Covenant）](https://joinmastodon.org/covenant)
[^3]: [Mastodon 文档：发布嘟文](https://docs.joinmastodon.org/user/posting/)
[^4]: [Mastodon 文档：设置个人资料](https://docs.joinmastodon.org/zh-cn/user/profile/)`,
  templates: [
    {
      id: 'single-toot',
      name: '单条嘟文',
      when: '一条观点、发现或资源分享',
      format: '默认 ≤500 字符；可附 4 张图',
      beats: [
        { label: '观点', text: '一句话说清看法或发现' },
        { label: '说明', text: '2–3 行解释或证据' },
        { label: '标签', text: '1–3 个相关话题标签' },
      ],
      style: '礼貌、克制、少营销味',
      avoid: ['跨平台广告话术', '堆砌标签', '无说明的链接'],
      sources: [{ name: 'Mastodon 文档：发布嘟文', url: 'https://docs.joinmastodon.org/user/posting/' }],
    },
    {
      id: 'thread',
      name: '线程',
      when: '把一个过程、观点或教程拆成多条',
      format: '1/n 开头 + 2–6 条 + 总结',
      beats: [
        { label: '开头', text: '1/n 说清主题与为什么值得看' },
        { label: '分点', text: '每条一个要点或一步' },
        { label: '总结', text: '总结或来源' },
      ],
      style: '每条可独立阅读；给媒体写 alt 文本',
      avoid: ['拖悬念', '刷屏', '跨平台复制粘贴带水印的图'],
      sources: [{ name: 'Mastodon 文档：发布嘟文', url: 'https://docs.joinmastodon.org/user/posting/' }],
    },
    {
      id: 'cw-longpost',
      name: '内容警告长文（CW）',
      when: '内容较长或涉及敏感话题，需要读者主动选择是否展开',
      format: 'CW + 正文；长度以实例限制为准',
      beats: [
        { label: '内容警告', text: '一句话说明读者将看到什么' },
        { label: '正文', text: '观点或过程，分段或分条' },
        { label: '来源', text: '链接或出处' },
      ],
      style: '清楚、尊重读者选择；不滥用 CW 博眼球',
      avoid: ['用 CW 写标题党', '敏感素材无警告', '无来源的长文'],
      sources: [{ name: 'Mastodon 文档：发布嘟文', url: 'https://docs.joinmastodon.org/user/posting/' }],
    },
    {
      id: 'poll',
      name: '投票 / 征求意见',
      when: '想快速收集同好意见，或让读者在两个方案里做选择',
      format: '1 条问题 + 最多 4 个选项（每项 ≤25 字符）；不能同时附图片或视频',
      beats: [
        { label: '问题', text: '一句话说清要选什么' },
        { label: '选项', text: '2–4 个互斥选项，每个都短，一眼能读完' },
        { label: '补充', text: '选项放不下的背景写在嘟文正文或回复里' },
      ],
      style: '问题具体、选项互斥、语气平等',
      avoid: ['选项超过 4 个', '问题太宽泛', '用投票做诱导或拉踩'],
      sources: [{ name: 'Mastodon 文档：发布嘟文', url: 'https://docs.joinmastodon.org/user/posting/' }],
    },
  ],
}