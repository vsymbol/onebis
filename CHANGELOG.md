# 更新记录

本文件记录 Onebis 面向用户的重要变化。版本号遵循语义化版本；首次公开版本之前的内部变化不逐项列出。

## 0.1.1 — 2026-12-20

### 安装与发布

- macOS 桌面安装包启用 Developer ID 签名与 Apple 公证，发布工作流构建后校验签名身份与公证票据。
- 桌面应用 bundle ID 改为 `com.vweiwo.onebis`。
- Windows 和 Linux 桌面安装包继续保持未签名。

## 0.1.0 — 首次公开发布

### 工作台

- 提供公众号、小红书、知乎、X、微博、Threads、Bluesky、Mastodon、即刻、少数派、V2EX、掘金、小众软件、抖音和视频号等 16 个平台的稿纸、字段检查与预览。
- 启动时自动用默认浏览器打开已解锁的工作台；访问令牌首次生成后存入系统钥匙串，之后重启、刷新和书签都不需要再次输入。
- 支持起草、审校、发布三个阶段，自动保存、本地版本、冲突提示、发布链接和一周数据记录。
- 支持富文本、Markdown、纯文本、话题和视频发布说明导出；不登录平台，也不自动发布。

### AI 与本地数据

- 提供 MCP HTTP 服务和 stdio 桥接，覆盖读取平台规范、新建、读取、保存、检查、阶段流转、导出和发布记录。
- 支持外部 OpenAI 兼容模型接口；Apple Silicon 可从源码准备本机 MLX 模型。
- 稿件、素材和版本保存在用户选择的内容目录，不依赖数据库；Onebis 没有遥测。

### 安装与发布

- 提供 macOS Apple Silicon、macOS Intel、Windows x64 和 Linux x64 桌面安装包，包括 DMG、ZIP 和 AppImage。
- 提供 `npx onebis` 完整工作台启动命令，以及独立 MCP 服务命令。
- 提供源码开发、生产构建、真实 npm 包安装检查和 MCP 新手流程验证。
- Windows、Linux 和 macOS Intel 安装包已在 GitHub Actions 的对应系统运行器上完成构建与启动验证。
- macOS 安装包尚未完成 Developer ID 签名与公证。
