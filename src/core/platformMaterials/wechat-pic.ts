import type { PlatformMaterial } from '../templates.ts'

export const wechatPic: PlatformMaterial = {
  positioning: `## 平台自述
公众号贴图是微信公众平台里的“图片消息”，微信官方账号“微信派”称其为“微信贴图”，并已支持发送、查看原图。[^1][^2]

## 面向的读者
面向在微信公众平台发布图片内容的公众号创作者，以及关注公众号、在微信内阅读图片消息的用户。[^1][^2]

## 来源

[^1]: [微信开放文档：新增草稿（图片消息规格）](https://developers.weixin.qq.com/doc/subscription/api/draftbox/draftmanage/api_draft_add)
[^2]: [微信派：微信贴图支持发布 2 亿像素原图](https://view.inews.qq.com/k/20260429A05AH900?no-redirect=1)`,
  rules: `## 发布规格

- 贴图最多 20 张图片，首张图片即封面；封面裁剪比例支持 1:1、16:9、2.35:1。[^1]
- 贴图以图为主、文字为辅，文字描述上限 300 字，支持静态图、GIF 动图，并可将 3 秒内短视频转为实况图片；标题、正文和图片上限以发布页为准。[^2]
- 支持原图与 2 亿像素图片（安卓微信 8.0.71 及以上，iOS 以实际版本为准）。[^2][^3]

## 内容红线

- 遵守《微信公众平台运营规范》和《微信外部链接内容管理规范》：不得发布违法违规、虚假、侵权、低俗或违规导流内容。[^4][^6]
- 不得利用 AI、脚本、接口或其他自动化方式替代真人完成内容创作与发布。[^5]
- 发布 AI 生成合成内容时需主动声明；不得删除、篡改、伪造或隐匿平台添加的 AI 标识，平台也会对疑似 AI 生成内容进行提示。[^7]
- 图片需拥有版权或已获授权，涉及人物肖像需取得同意；引用、转载他人内容需注明来源。[^6]

## 审核与分发要点

- 贴图发布后在“看一看”有独立大图展示。[^2]
- 违规贴图会按《微信公众平台运营规范》处置，可能被删除内容、限制功能或封禁账号。[^6]

## 来源

[^1]: [微信开放文档：新增草稿（图片消息规格）](https://developers.weixin.qq.com/doc/subscription/api/draftbox/draftmanage/api_draft_add)
[^2]: [微信贴图功能升级报道（PChome，2026-04-29）](https://article.pchome.net/news/13197.html)
[^3]: [微信派：微信贴图支持发布 2 亿像素原图](https://view.inews.qq.com/k/20260429A05AH900?no-redirect=1)
[^4]: [微信外部链接内容管理规范](https://weixin.qq.com/agreement/weixin_external_links_content_management_specification)
[^5]: [微信公众平台新增非真人自动化创作规定（光明网）](https://m.gmw.cn/2026-04/10/content_1304412022.htm)
[^6]: [微信公众平台运营规范](https://weixin.qq.com/cgi-bin/readtemplate?t=business%2Ffaq_operation_tmpl&lang=zh_CN)
[^7]: [微信：用户发布 AI 生成合成内容需主动声明（光明网，2025-08-31）](https://m.gmw.cn/toutiao/2025-08/31/content_1304131434.htm)`,
  templates: [
    {
      id: 'image-recap',
      name: '图文速记',
      when: '把一次活动、一个观点或一组信息做成图片速记',
      format: '3–9 张图 + ≤300 字说明；首图按 1:1、16:9 或 2.35:1 安全构图',
      beats: [
        { label: '封面', text: '主题 + 一句话结论' },
        { label: '要点', text: '每张图一个要点' },
        { label: '收尾', text: '总结图或行动提示' },
      ],
      style: '图大字少；每张图能独立看懂',
      avoid: ['图片堆满小字', '顺序混乱', '标题党'],
      sources: [{ name: '微信贴图功能升级报道（PChome，2026-04-29）', url: 'https://article.pchome.net/news/13197.html' }],
    },
    {
      id: 'step-cards',
      name: '步骤图 / 清单图',
      when: '把步骤或清单做成连续图片，读者横滑照着做',
      format: '封面 + 每图一步 + 总结图',
      beats: [
        { label: '封面', text: '目标与步骤数' },
        { label: '步骤', text: '每张图一个动作 + 截图/示意' },
        { label: '总结', text: '检查清单或常见坑' },
      ],
      style: '步骤编号醒目；每张图一个动作',
      avoid: ['一张图塞多步', '截图模糊', '缺少前置条件'],
      sources: [{ name: '微信开放文档：新增草稿（图片消息规格）', url: 'https://developers.weixin.qq.com/doc/subscription/api/draftbox/draftmanage/api_draft_add' }],
    },
    {
      id: 'compare-cards',
      name: '对比图',
      when: '两个或多个选项对比，一张图看出差别',
      format: '左 A 右 B 的对比图 + 图下 1 句结论',
      beats: [
        { label: '维度', text: '先给对比维度' },
        { label: '对比图', text: '左右并排，同维度对齐' },
        { label: '结论', text: '图下写清选谁、适合谁' },
      ],
      style: '同图幅对比；字少；结论直接',
      avoid: ['维度不一致', '不写结论', '只放 logo 不放体验'],
      sources: [{ name: '微信贴图功能升级报道（PChome，2026-04-29）', url: 'https://article.pchome.net/news/13197.html' }],
    },
    {
      id: 'live-moment',
      name: '实况 / 生活瞬间',
      when: '记录一个刚发生的瞬间或当下心情，用图片和一句话留住现场',
      format: '1–3 张图 + ≤100 字短说明；可用 3 秒内短视频转实况图',
      beats: [
        { label: '瞬间', text: '一张或几张现场图，主体清楚' },
        { label: '一句话', text: '当时发生了什么、我的感受' },
        { label: '补充', text: '地点、时间或拍法可放说明里' },
      ],
      style: '生活感、真实、少修图；文字像随手记',
      avoid: ['长文大段', '过度修图', '暴露隐私位置或他人正脸'],
      sources: [
        { name: '微信贴图功能升级报道（PChome，2026-04-29）', url: 'https://article.pchome.net/news/13197.html' },
        { name: '微信派：微信贴图支持发布 2 亿像素原图', url: 'https://view.inews.qq.com/k/20260429A05AH900?no-redirect=1' },
      ],
    },
  ],
}