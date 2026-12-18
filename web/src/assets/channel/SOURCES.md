# Onebis 渠道标识来源

渠道标必须用各平台公布的标准图形，不要在组件里手绘或改形。矢量件保持路径与官方填色；位图用站点公布的应用图标。

| 文件 | 用途 | 标准件来源 |
|------|------|------------|
| `wechat.svg` | 公众号 | [微信开放平台 · 设计资源 · 微信 Button](https://developers.weixin.qq.com/doc/oplatform/Downloads/Design_Resource.html) |
| `xiaohongshu.png` | 小红书 | 小红书站点应用图标（`apple-touch-icon`，红底白字“小红书”） |
| `x.svg` | X | [Simple Icons · X](https://simpleicons.org/icons/x) |
| `weibo.svg` | 微博 | [Simple Icons · Sina Weibo](https://simpleicons.org/icons/sinaweibo)（微博红 #E6162D） |
| `threads.svg` | Threads | [Simple Icons · Threads](https://simpleicons.org/icons/threads) |
| `bluesky.svg` | Bluesky | [Simple Icons · Bluesky](https://simpleicons.org/icons/bluesky)（品牌蓝 #1185FE） |
| `mastodon.svg` | Mastodon | [Simple Icons · Mastodon](https://simpleicons.org/icons/mastodon)（品牌紫 #6364FF） |
| `zhihu.svg` | 知乎 | [Simple Icons · Zhihu](https://simpleicons.org/icons/zhihu)（官方蓝 #0084FF） |
| `sspai.png` | 少数派 | [少数派站点图标](https://cdn-static.sspai.com/favicon/sspai.ico)（红底 π）。原图四周有透明边，已裁到圆形外缘，使它和方标占同一外框。 |
| `v2ex.svg` | V2EX | [Simple Icons · V2EX](https://simpleicons.org/icons/v2ex)（官方黑色折标） |
| `juejin.svg` | 掘金 | [Simple Icons · Juejin](https://simpleicons.org/icons/juejin)（品牌蓝 #1E80FF，与站点 apple-touch 同形） |
| `appinn.png` | 小众软件 | [小众软件站点图标](https://static3cdn.appinn.com/images/./cropped-Appinn-icon-152-192x192.jpg)（蓝底白水滴，192×192） |
| `jike.png` | 即刻 | [即刻公布的应用图标](https://static.codefuture.top/jike-is-back/logo.b0afbeb1.png)（黄底 J，从整图裁出方标） |
| `douyin.svg` | 抖音 | [Simple Icons · TikTok](https://simpleicons.org/icons/tiktok)（字节跳动音符，抖音与国际版同形） |
| `wechat-channels.svg` | 视频号 | [Remix Icon · wechat-channels-fill](https://github.com/Remix-Design/RemixIcon)（Remix Icon License v1.0，微信视频号标识） |

知乎底栏的“看山”使用 2026-12-13 真机 `PNM-AN10`、知乎 11.19.0 推荐流截图提取的透明蒙版 `zhihu-kanshan.png`。原图节点为 `com.zhihu.android:id/tab_icon`，边界 `[282,2204][366,2288]`，显示尺寸为 28dp；蒙版只保留轮廓覆盖率，由 CSS `currentColor` 着色。它不是官方矢量原件，也不是第三方重绘。

X 底部的 Grok 入口使用 [`@lobehub/icons-static-svg`](https://github.com/lobehub/lobe-icons) 的 Grok 路径（MIT），直接内联在 `OutboxPreview.tsx`，跟随按钮文字颜色。操作栏中的三角赞同、知乎与抖音的星标收藏、三点评论、微博拇指赞等使用当前 `lucide-react` 版本中与真机形态对应的图标，不把这些通用图标称为平台官方矢量资产。小红书收藏在 2026-12-13 的 `PNM-AN10`、小红书 9.58.1 公开笔记详情中为五角星，已据此改用 `lucide-react` 的星形轮廓；它仍不是官方矢量资产。

稿件台的界面小图标和阶段三枚是同一套自绘轮廓：只描边、不填色，图形落在同一块正方形里。Onebis 用台面分栏标。朋友圈没有单独的应用图标，技术群也没有平台标识；两者都是即刻短帖的分发动作，不进入发布记录，也不单列侧栏。

`mono/` 里的黑白标由上表原件生成，只给侧栏闲置状态。色块方标保留方块和图形的黑白关系；单色线标收成墨色。当前渠道仍用上面的彩色原件。深色外观把黑白标反相，不改原件。

各平台名称与标识属于各自权利人，这些图标只用于标识对应平台。完整图标来源、许可文本和免责声明见根目录的 [THIRD_PARTY_NOTICES.md](../../../../THIRD_PARTY_NOTICES.md)。
