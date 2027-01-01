import type { PlatformMaterial } from '../templates.ts'

export const wechat: PlatformMaterial = {
  positioning: `## 平台自述
微信公众平台上的公众号为媒体和个人提供一种新的信息传播方式，帮助运营者与读者沟通和管理；服务号则为企业和组织提供业务服务与用户管理能力。[^1]

## 面向的读者
面向媒体、个人以及企业和组织等公众号与服务号运营者，也面向关注公众号、在微信内获取信息和服务的读者。[^1]

## 来源

[^1]: [微信公众平台](https://mp.weixin.qq.com/)`,
  rules: `## 发布规格

- 公众号编辑器：标题不超过 64 字（通过草稿接口提交时上限为 32 字），摘要不超过 120 字，正文最多 5 万字；单张图片不超过 10MB（以发布页为准）。[^1][^6]
- 图文消息封面按 2.35:1（头条图）和 1:1（次条图、分享图）裁剪，微信开放社区答复给出的最佳尺寸分别为 900×383 和 383×383。[^12]
- 群发权限：公众号每天可群发 1 次，服务号每个自然月可群发 4 次；认证服务号用户每月最多接收 4 条群发消息。[^8]
- 原文链接和正文外链需符合《微信外部链接内容管理规范》。[^2]
- 原创声明需在编辑时主动选择，经群发原创校验后显示原创标识；公开内容、营销宣传、未授权翻译加工等不属原创范围；转载已声明原创的文章需获授权并通过官方转载入口或白名单。[^9]
- 自 2026 年 12 月 10 日起，微信加强自媒体账号信息注册、修改核验：规范账号 ID 与名称修改频次，核验专业资质、职业职称、荣誉头衔等身份信息，并从严核验账号信息中的引流类信息。[^10]

## 内容红线

- 《微信公众平台运营规范》新增“非真人自动化创作行为”：公众号和服务号不得利用 AI、脚本、接口或其他自动化方式，替代真人完成内容创作、发布等流程；不得传播、推广这类自动化创作教程或服务。[^3]
- 《微信公众号和服务号推荐运营规范》不鼓励低创作度内容：正文主体主要由 AIGC 生成且未声明 AI 辅助创作、含事实错误或虚构数据、套路化批量灌水，均可能被限制推荐。[^11]
- 发布 AI 生成合成内容时需主动声明；不得删除、篡改、伪造或隐匿平台添加的 AI 标识，平台也会对疑似 AI 生成内容进行提示。[^7]
- 不得发布违法违规、虚假、侵权、诱导分享与违规导流内容；使用他人文字、图片、视频和字体需获得授权并注明来源；外链按《微信外部链接内容管理规范》执行。[^2][^5]

## 审核与分发要点

- 微信鼓励合理使用工具辅助创作，但反对完全由自动化程序替代真人完成内容生产；违规可能被流量限制、删文、限制能力或封禁。[^3]
- 图文阅读来源包括公众号消息、聊天会话、朋友圈、公众号主页、推荐和搜一搜等场景，平台可提供各场景阅读人数。[^4]

## 来源

[^1]: [微信公众号编辑器的容量规格](https://developers.weixin.qq.com/community/develop/doc/000200289847d025d679fa0ab56809)
[^2]: [微信外部链接内容管理规范](https://weixin.qq.com/agreement/weixin_external_links_content_management_specification)
[^3]: [微信公众平台新增非真人自动化创作规定（光明网）](https://m.gmw.cn/2026-04/10/content_1304412022.htm)
[^4]: [获取发表内容每日阅读数据（微信开放文档）](https://developers.weixin.qq.com/doc/service/api/wedata/news/api_getarticleread)
[^5]: [微信公众平台运营规范](https://weixin.qq.com/cgi-bin/readtemplate?t=business%2Ffaq_operation_tmpl&lang=zh_CN)
[^6]: [微信开放文档：新增草稿](https://developers.weixin.qq.com/doc/service/api/draftbox/draftmanage/api_draft_add)
[^7]: [微信：用户发布 AI 生成合成内容需主动声明（光明网，2025-08-31）](https://m.gmw.cn/toutiao/2025-08/31/content_1304131434.htm)
[^8]: [微信开放文档：群发消息](https://developers.weixin.qq.com/doc/subscription/guide/product/message/Batch_Sends.html)
[^9]: [微信公众平台文章原创保护指引](https://mp.weixin.qq.com/cgi-bin/announce?action=getannouncement&key=11565151480ZCKVy&version=1&lang=zh_CN&platform=2)
[^10]: [微信平台关于规范“自媒体”账号信息管理的公告（环球网，2026-12-05）](https://m.huanqiu.com/article/4UIrrHmiqM5)
[^11]: [微信团队回应打击公众号“非真人自动化创作”（新浪财经，2026-04-09）](https://finance.sina.com.cn/wm/2026-04-09/doc-inhtxkat5709174.shtml)
[^12]: [公众号推文封面比例与最佳尺寸（微信开放社区，2023-08-09）](https://developers.weixin.qq.com/community/minihome/doc/000ca6640208a083702030c9e61000)`,
  templates: [
    {
      id: 'method-longform',
      name: '深度方法长文',
      when: '把一个方法、经验或判断讲透，适合作为公众号的头条或次条长文',
      format: '1500–3000 字；标题不超过 64 字，摘要不超过 120 字，封面按 2.35:1 裁剪（建议 900×383）',
      beats: [
        { label: '场景', text: '一个读者经历过的具体场景或问题' },
        { label: '方法', text: '3–5 步的方法框架，每步一句话说清' },
        { label: '案例', text: '一个真实的操作过程与结果' },
        { label: '边界', text: '不适用的情况与常见误区' },
        { label: '清单', text: '可以照着执行的 3 条以内行动' },
      ],
      style: '口语但克制；短段 + 小标题；结论先行，少堆金句',
      avoid: ['标题党、夸大承诺', '通篇没有具体例子', '职场黑话和空心词'],
      sources: [{ name: '微信公众平台图文编辑规格', url: 'https://developers.weixin.qq.com/community/develop/doc/000200289847d025d679fa0ab56809' }],
    },
    {
      id: 'tool-review',
      name: '工具 / 产品评测',
      when: '介绍一个工具、产品或服务，帮读者判断值不值得用',
      format: '1200–2500 字 + 6–10 张实测截图；标题不超过 64 字',
      beats: [
        { label: '结论', text: '一句话说清它适合谁、不适合谁' },
        { label: '实测', text: '在真实任务里的使用过程与结果' },
        { label: '优点与限制', text: '各 2–3 条，有对比对象' },
        { label: '建议', text: '按场景给出选型建议' },
      ],
      style: '先结论、证据先行；写明价格与利益相关',
      avoid: ['只罗列参数没有体验', '隐藏收费或推广关系', '夸张对比'],
      sources: [{ name: '微信公众平台图文编辑规格', url: 'https://developers.weixin.qq.com/community/develop/doc/000200289847d025d679fa0ab56809' }],
    },
    {
      id: 'retrospective',
      name: '复盘 / 观点',
      when: '对一次经历、一个现象或一个决定做复盘，给出自己的判断',
      format: '1500–2500 字；3–4 个小标题；标题不超过 64 字',
      beats: [
        { label: '发生了什么', text: '时间、动作、结果，交代事实' },
        { label: '关键判断', text: '当时怎么想、依据是什么' },
        { label: '代价与结果', text: '付出的成本和得到的反馈' },
        { label: '启发', text: '对读者的可迁移结论' },
      ],
      style: '第一人称、有细节、承认不确定',
      avoid: ['事后诸葛式的完美叙事', '只讲情绪不讲事实', '把个例说成普适规律'],
      sources: [{ name: '微信公众平台图文编辑规格', url: 'https://developers.weixin.qq.com/community/develop/doc/000200289847d025d679fa0ab56809' }],
    },
    {
      id: 'checklist-tutorial',
      name: '清单 / 教程',
      when: '把一个流程拆成可照着做的步骤，适合工具使用、准备工作、验收清单',
      format: '800–2000 字；编号步骤 + 关键截图；标题不超过 64 字',
      beats: [
        { label: '目标', text: '做完能得到什么结果' },
        { label: '前置', text: '需要准备的工具、权限或材料' },
        { label: '步骤', text: '编号步骤，每步一个动作' },
        { label: '常见坑', text: '最常见的 2–3 个失败点' },
        { label: '检查清单', text: '发布或交付前逐项核对' },
      ],
      style: '动词开头、每步可复现；不写废话',
      avoid: ['缺步骤，或依赖读者不了解的上下文', '步骤超过 10 步不分组', '用截图替代关键说明'],
      sources: [{ name: '微信公众平台图文编辑规格', url: 'https://developers.weixin.qq.com/community/develop/doc/000200289847d025d679fa0ab56809' }],
    },
    {
      id: 'people-story',
      name: '人物 / 故事',
      when: '讲一个真实人物或团队的经历，让读者从具体故事里理解一个行业或问题',
      format: '2000–4000 字 + 3–5 张人物或现场图',
      beats: [
        { label: '人物', text: '是谁、正在面对什么问题' },
        { label: '处境', text: '起因、限制与关键选择' },
        { label: '转折', text: '做过哪些尝试、遇到什么变化' },
        { label: '结果', text: '现在怎样、付出了什么代价' },
        { label: '启发', text: '对读者的可复用经验' },
      ],
      style: '细节和引语具体；少形容词、多事实；时间线清楚',
      avoid: ['没有信源的细节', '把普通人写成完人', '用故事包装软文'],
      sources: [{ name: '微信公众平台运营规范', url: 'https://weixin.qq.com/cgi-bin/readtemplate?t=business%2Ffaq_operation_tmpl&lang=zh_CN' }],
    },
  ],
}