import type { PlatformMaterial } from '../templates.ts'

export const jike: PlatformMaterial = {
  positioning: `## 平台自述
即刻是一个基于兴趣同好的交友社区，口号是“享受探索、表达和创造”。用户可以在不同兴趣圈子里记录生活、表达想法，认识兴趣相投的人。[^1]

## 面向的读者
面向对各类兴趣有热情、希望找到同好并在线上或线下交流的年轻人。官方介绍称“会玩有意思的人都在即刻”。[^1]

## 来源

[^1]: [即刻 App Store 页](https://apps.apple.com/cn/app/%E5%8D%B3%E5%88%BBapp/id966129812)`,
  rules: `## 发布规格

- 动态字数、图片或视频数量、投票和圈子发帖规则以即刻 App 发布页为准。
- 限时日记发布 48 小时后仅自己可见。[^2]
- 未满 18 周岁不应注册和使用即刻；账号仅限本人使用，不得赠与、借用、出租或售卖。[^3][^4]

## 内容红线

- 遵守法律法规与即刻平台规则：不得发布违法违规、色情低俗、赌博暴力、谣言、侮辱诽谤，或侵犯他人名誉、肖像、知识产权、商业秘密与隐私的内容。[^3]
- 未经对方同意不得发布其隐私、个人信息或资料；不得发布骚扰、广告、过度营销或垃圾信息。[^3]
- 未经平台许可，不得在即刻内发布广告、销售商品或进行其他商业行为；头像、昵称、简介等资料不得冒充他人身份。[^3]
- 不得利用插件、外挂或未授权第三方工具干扰平台正常运行。[^3]
- 冒用身份、编造公司任职信息和用 AI 批量自动回复评论会被处罚；不得伪装他人或用 AI 代替本人互动。[^1]

## 审核与分发要点

- 即刻以兴趣圈子和关注关系组织内容，并提供个性化推荐。[^2]
- 违规内容会被拒绝发布、删除或屏蔽，账号可能被短期禁言、限制功能直至永久关闭；涉嫌违法内容会向有关部门报告，用户可举报违规内容。[^3]
- 官方风纪委员强调真实表达与真诚友善的互动，反对用虚假身份或 AI 代替本人交流。[^1]

## 来源

[^1]: [即刻官方风纪委员主页](https://m.okjike.com/users/fengjiweiyuan)
[^2]: [即刻 App Store 页](https://apps.apple.com/cn/app/%E5%8D%B3%E5%88%BBapp/id966129812)
[^3]: [即刻软件许可及服务协议](https://post.jellow.club/jike-agreement/)
[^4]: [即刻隐私政策](https://post.jellow.club/jike-privacy/)`,
  templates: [
    {
      id: 'specific-discovery',
      name: '一条具体的发现',
      when: '发现了一个有用的东西、一个现象或一个细节，想分享给同好',
      format: '1–5 行 + 1–3 张图',
      beats: [
        { label: '发现', text: '第一行说清发现了什么' },
        { label: '细节', text: '关键细节或数据' },
        { label: '意义', text: '一句为什么值得说' },
      ],
      style: '口语、具体；像发朋友圈但有信息量',
      avoid: ['空泛感慨', '只转链接不加说明', '硬广'],
      sources: [{ name: '即刻 App Store 页', url: 'https://apps.apple.com/cn/app/%E5%8D%B3%E5%88%BBapp/id966129812' }],
    },
    {
      id: 'process-log',
      name: '过程记录',
      when: '正在做一件事，想记录进展或收集反馈',
      format: '1–5 行，可连续发多条',
      beats: [
        { label: '起点', text: '在做什么、为什么做' },
        { label: '动作', text: '这一步做了什么' },
        { label: '结果', text: '得到什么反馈或数据' },
        { label: '下一步', text: '接下来准备做什么' },
      ],
      style: '真实、有进度；不端着',
      avoid: ['只发“开始了”没下文', '夸大成果', '重复刷屏'],
      sources: [{ name: '即刻 App Store 页', url: 'https://apps.apple.com/cn/app/%E5%8D%B3%E5%88%BBapp/id966129812' }],
    },
    {
      id: 'experience-question',
      name: '体验 / 提问',
      when: '分享一次体验，或向圈子里的人请教一个具体问题',
      format: '1–5 行 + 图',
      beats: [
        { label: '场景', text: '什么时候、在哪里、发生了什么' },
        { label: '感受', text: '我的真实感受或判断' },
        { label: '问题', text: '想请教的具体问题' },
      ],
      style: '真诚、具体；问题要能回答',
      avoid: ['引战', '问题太大没有边界', '匿名爆料'],
      sources: [{ name: '即刻 App Store 页', url: 'https://apps.apple.com/cn/app/%E5%8D%B3%E5%88%BBapp/id966129812' }],
    },
    {
      id: 'moment-diary',
      name: '限时日记',
      when: '想说一句不留在公开时间线的话，或记录当下的情绪与想法',
      format: '1–3 行短文字，可配 1 张图；48 小时后仅自己可见',
      beats: [
        { label: '此刻', text: '现在的场景或心情，一句话说清' },
        { label: '想法', text: '最想记下的一件事或一个念头' },
        { label: '可选', text: '配一张现场图或截图' },
      ],
      style: '口语、短、真实；不为凑字数',
      avoid: ['长篇大论', '硬广或引流', '留下不想公开的隐私信息'],
      sources: [{ name: '即刻 App Store 页', url: 'https://apps.apple.com/cn/app/%E5%8D%B3%E5%88%BBapp/id966129812' }],
    },
  ],
}