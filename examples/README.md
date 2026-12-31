# 示例目录（examples/）

这是随包发布的品牌示例内容，包括公众号"山丘手记"和工具"例记"。这些内容用于在还没换稿件目录时提供完整的演示数据，同时展示各平台内容目录的组织方式。该目录默认可读写，可以直接修改；想和仓库内容分开，可以在设置里换成自己的文件夹。

- **默认可写目录**：还没换过稿件目录时，页面直接使用本目录，修改会写回这里。想保存到别处时，在设置里换一个文件夹。
- **平台资料内置在 onebis**：16 个平台的平台定位、平台规则与稿件模板都随 onebis 内置，不从内容目录读取，也不随稿件目录变化。内容目录不预置 `platforms/` 目录；账号名称、头像、金字塔分层等账号资料由用户填写，onebis 按平台自动创建 `platforms/<line>/profile.json` 与 `assets/` 保存。

## 授权许可

本目录内的示例稿件、图片与元数据均以 [CC0 1.0](./LICENSE) 协议发布，允许自由复制、修改与再分发，无需署名。onebis 代码以 [FSL-1.1-ALv2](../LICENSE) 许可证发布，见 [NOTICE](../NOTICE)。

## 目录结构

- `wechat/`、`zhihu/`、`sspai/`、`v2ex/`、`juejin/`、`appinn/`：保存长文。公众号附带一篇完整示例文章。
- `x/`、`jike/`：保存动态。微博、Threads、Bluesky 和 Mastodon 未预置示例稿件，新建后会自动建立对应目录。
- `xiaohongshu/`：保存图文，包含小红书图文笔记。
- `douyin/`：保存短视频稿件，每篇稿件独立目录内含 `item.json`、`content.json` 和 `script` 字段。
- `skills/`：技能目录。每个技能一个独立目录，含 `SKILL.md`、`CHANGELOG.md`、`references/` 与 `assets/`；示例技能 `wechat-article-demo` 覆盖公众号。
- `platforms/`（**不在本目录**）：只存账号资料与素材——账号名称、头像、金字塔、承诺与 `assets/`，由用户自行填写。程序首次保存时会自动创建目录和默认 `profile.json`。平台定位、平台规则与稿件模板内置在 onebis，不存在这里。
