import type { PlatformMaterial } from '../templates.ts'

export const douyin: PlatformMaterial = {
  positioning: `## 平台自述
抖音将自身定位为“记录美好生活”的生活分享平台，致力于为广大用户提供健康、和谐、开放、友爱的社区环境。[^1]平台内容覆盖短视频、直播、短剧和中长视频，鼓励原创、真实、优质的表达。[^1][^2]

## 面向的读者
面向每天用抖音观看和分享生活的广大用户，也面向希望通过平台记录生活、分享专业知识或连接客户的创作者、商家和机构。[^1][^2]

## 来源

[^1]: [抖音社区自律公约](https://aweme.snssdk.com/falcon/fe_douyin_security_react/self_discipline_convention/?hide_nav_bar=1&enter_from=h5_douyin_user_service_agreement)
[^2]: [抖音 App Store 页](https://apps.apple.com/cn/app/%E6%8A%96%E9%9F%B3/id1142110895)`,
  rules: `## 发布规格

- 视频时长、分辨率、标题、文案、话题和封面限制以抖音发布页为准。
- 短视频发布时必须从 6 类内容标注中选择一项：含有虚构演绎内容、含有 AI 生成内容、含有营销信息、内容为转载、内容为个人观点或无需标注。[^6]
- 巨量星图营销内容需按《抖音短视频内容制作规范》补齐行业资质与投放资质，并通过广告审核；商业内容需同时符合抖音社区规范与巨量星图行业规范。[^1][^2]

## 内容红线

- 遵守《抖音社区自律公约》：不得色情低俗、违背公序良俗、危害未成年人、炫富歧视、诱导互动、搬运非原创素材。[^1]
- 星图规范明确禁止虚假宣传、绝对化用语（最好、第一、唯一等）、无法考证话术、保证功效或收益、贬低竞品、违规低价引流和站外导流。[^2]
- 营销字幕不得出现具体促销打折信息或引导用户至其他第三方平台。[^2]
- 发布涉国内外时事、公共政策、社会事件等信息时，需准确标注信息来源；AI 生成或合成的非真实音视频及其他易混淆内容需以显著方式标识。[^3]
- 制作或发布 AI 内容需使用平台标识功能主动添加显式标识；未主动标识的，平台会检测并补充提示，同时为 AI 内容添加或更新隐式标识。[^4]
- 生活服务或团购带货内容使用 AIGC 时，需在发布页添加“内容由 AI 生成”自主声明；不得用 AI 虚构门店、商品，或排队、拥挤、抢购等场景，也不得夸大分量与效果；未经授权不得用他人肖像、声音、作品做换脸、仿声、改编。[^5]
- 平台依据《抖音网络暴力治理规范（2026版）》治理网暴：以指向性、危害性、规模化作为判定要素，并对未成年人、老年人等群体采取特别保护。[^7]

## 审核与分发要点

- 内容发布后展示在推荐、关注、搜索和同城等场景；平台鼓励原创、画质清晰、表达真实的内容，反对拼接网络图片、虚假做作或夸大营造虚假人设。[^1]
- 违规内容会被删除或屏蔽，账号可能被禁言或封禁；用户可对违规内容或行为进行举报。[^1]

## 来源

[^1]: [抖音社区自律公约](https://aweme.snssdk.com/falcon/fe_douyin_security_react/self_discipline_convention/?hide_nav_bar=1&enter_from=h5_douyin_user_service_agreement)
[^2]: [巨量星图：抖音短视频内容制作规范](https://www.xingtu.cn/help-center/author/109250)
[^3]: [“抖音”用户服务协议](https://sf3-cdn-tos.douyinstatic.com/obj/ies-hotsoon-draft/douyin_agreement/agreements.html)
[^4]: [抖音升级 AI 内容标识功能（光明网）](https://m.gmw.cn/toutiao/2025-09/03/content_1304133959.htm)
[^5]: [抖音修订《生活服务 AIGC 创作规范》（极目新闻，2026-12-04）](http://www.ctdsb.net/c1476_202612/2922913.html)
[^6]: [中央网信办：规范短视频内容标注答记者问](https://www.cac.gov.cn/2026-05/12/c_1780328273108117.htm)
[^7]: [抖音升级网暴治理规范（新京报，2026-03-23）](https://m.bjnews.com.cn/detail/1774246050129338.html)`,
  templates: [
    {
      id: 'knowledge-talking-head',
      name: '知识口播',
      when: '用 30–90 秒讲清一个观点、方法或判断',
      format: '9:16 竖屏；30–90 秒；字幕全程',
      beats: [
        { label: '钩子', text: '前 3 秒抛出问题或反常识结论' },
        { label: '问题', text: '说清读者遇到的场景' },
        { label: '三点', text: '3 个要点，每点一句 + 例子' },
        { label: '行动', text: '一句可执行建议或提问' },
      ],
      style: '真人出镜或口播；短句；字幕大而清楚',
      avoid: ['前 3 秒寒暄', '一镜到底无节奏', '堆术语'],
      sources: [{ name: '巨量星图：抖音短视频内容制作规范', url: 'https://www.xingtu.cn/help-center/author/109250' }],
    },
    {
      id: 'scene-demo',
      name: '场景演示 / 短剧',
      when: '用一个小场景演示问题与解法，适合沟通、工具、生活技巧',
      format: '9:16 竖屏；30–90 秒；字幕 + 场景字幕',
      beats: [
        { label: '冲突', text: '0–3 秒给出尴尬或难题' },
        { label: '演示', text: '展示错误做法与后果' },
        { label: '反转', text: '给出正确做法' },
        { label: '收尾', text: '一句总结或提问' },
      ],
      style: '对白自然、节奏快；表演不过火',
      avoid: ['夸张低俗', '危险动作', '未经同意拍路人'],
      sources: [
        { name: '巨量星图：抖音短视频内容制作规范', url: 'https://www.xingtu.cn/help-center/author/109250' },
        { name: '抖音社区自律公约', url: 'https://aweme.snssdk.com/falcon/fe_douyin_security_react/self_discipline_convention/?hide_nav_bar=1&enter_from=h5_douyin_user_service_agreement' },
      ],
    },
    {
      id: 'step-tutorial',
      name: '步骤教程',
      when: '教一个能立刻上手的操作或做法',
      format: '9:16 竖屏；45–90 秒；步骤字幕编号',
      beats: [
        { label: '目标', text: '开头 3 秒说清做完能得到什么' },
        { label: '步骤', text: '3–5 步，每步一个镜头' },
        { label: '成品', text: '展示结果' },
      ],
      style: '镜头干净；每步配大字幕',
      avoid: ['步骤过快看不清', '跳步', '封面与内容不符'],
      sources: [{ name: '巨量星图：抖音短视频内容制作规范', url: 'https://www.xingtu.cn/help-center/author/109250' }],
    },
    {
      id: 'list-roundup',
      name: '清单 / 盘点',
      when: '把多个同类东西整理成一条视频，方便收藏',
      format: '9:16 竖屏；60–90 秒；每项 3–5 秒',
      beats: [
        { label: '总览', text: '开头说清盘点几个、适合谁' },
        { label: '逐项', text: '每项一个画面 + 一句说明' },
        { label: '总结', text: '给出首选或使用建议' },
      ],
      style: '节奏均匀；编号清楚；每项信息不重复',
      avoid: ['塞入过多条目', '无说明只放画面', '搬运他人视频片段'],
      sources: [{ name: '巨量星图：抖音短视频内容制作规范', url: 'https://www.xingtu.cn/help-center/author/109250' }],
    },
  ],
}