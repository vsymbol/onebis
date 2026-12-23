<div align="center">
  <img src="./web/public/app-icon.png" alt="Onebis" width="128">

  <h1>Onebis</h1>

  <p>
    <strong>多平台稿件管理与营销工作台</strong><br>
    <sub>公众号 · 小红书 · 知乎 · X · 抖音等 16 个平台</sub>
  </p>

  <p>
    <a href="https://github.com/vsymbol/onebis/actions/workflows/ci.yml"><img src="https://github.com/vsymbol/onebis/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-blue.svg" alt="Apache-2.0 许可证"></a>
    <a href="https://github.com/vsymbol/onebis/releases"><img src="https://img.shields.io/github/v/release/vsymbol/onebis" alt="GitHub Release"></a>
    <a href="https://codecov.io/gh/vsymbol/onebis"><img src="https://img.shields.io/codecov/c/github/vsymbol/onebis" alt="单测与集成测试覆盖率"></a>
    <a href="#下载与安装"><img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-4B5563" alt="支持平台：macOS、Windows、Linux"></a>
    <a href="./docs/MCP接入.md"><img src="https://img.shields.io/badge/MCP-Streamable%20HTTP-6D28D9" alt="MCP Streamable HTTP"></a>
  </p>

  <p>
    <sub><a href="#核心能力">核心能力</a> · <a href="#快速开始">快速开始</a> · <a href="#功能现状与路线图">功能现状</a> · <a href="#支持的平台">平台能力</a> · <a href="#让自己的-ai-写稿">MCP</a> · <a href="#稿件与隐私">数据边界</a> · <a href="#english">English</a></sub>
  </p>
</div>

<p align="center">
  <img src="./docs/今日.png" width="900" alt="Onebis 今日页，按起草、审校、发布三列排列稿件。">
</p>

Onebis 是一款开源、支持自建部署的多平台稿件管理与营销工作台。

它面向创作者、运营团队与营销人员：在同一套工作空间里管理多平台稿件，按目标平台的字段与预览检查内容，再把发布链接和一周数据记回同一份稿件档案。策划、稿件与发布记录不再散落在不同后台。

## 核心能力

1. **稿件统一管理**<br>集中存储多平台稿件，支持版本追踪与按平台差异化适配。
2. **多平台适配**<br>覆盖公众号、小红书、知乎、X、抖音等 16 个平台，按各自字段与格式检查稿件。
3. **发布流程管理**<br>按平台整理正文与素材，登记发布链接并回填一周数据；登录、直接发布与排期在路线图中。
4. **开源自建部署**<br>Apache-2.0，完整代码可自行部署，稿件以普通文件保存，不依赖数据库。
5. **AI 内容协同**<br>通过 MCP 接入 Cursor、Claude Code、Codex 等，也可在应用内接 DeepSeek、智谱 GLM、OpenRouter 或本机模型。
6. **营销工作流支撑**<br>策划、稿件、发布记录与回填数据放在同一目录，个人和团队沿用同一套流程。

## 适用人群

- **独立内容创作者**：统一管理多平台稿件与版本。
- **新媒体运营**：统筹多平台稿件与发布记录。
- **营销与增长团队**：把策划、稿件与发布数据放在一处。
- **开发者**：基于开源代码接入自有模型、内部系统或自动化流程。

> **首次公开版本状态：** 0.1.0 已发布到 npm 和 GitHub Releases，当前最新版本为 0.1.1：macOS 安装包已使用 Developer ID 签名并公证，Windows 安装包未签名。下方安装包链接与 `npx onebis` 命令可用；也可以继续按[源码运行](#从源码运行)启动。

## 快速开始

### 下载与安装

<table>
  <thead>
    <tr>
      <th scope="col" align="left" valign="middle" width="400">方式</th>
      <th scope="col" align="left" valign="middle" width="450">适用环境</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="left" valign="middle"><a href="https://github.com/vsymbol/onebis/releases">macOS Apple Silicon 安装包</a></td>
      <td align="left" valign="middle">M 系列芯片的 Mac</td>
    </tr>
    <tr>
      <td align="left" valign="middle"><a href="https://github.com/vsymbol/onebis/releases">macOS Intel 安装包</a></td>
      <td align="left" valign="middle">Intel 芯片的 Mac</td>
    </tr>
    <tr>
      <td align="left" valign="middle"><a href="https://github.com/vsymbol/onebis/releases">Windows 安装包</a></td>
      <td align="left" valign="middle">Windows x64</td>
    </tr>
    <tr>
      <td align="left" valign="middle"><a href="https://github.com/vsymbol/onebis/releases">Linux AppImage</a></td>
      <td align="left" valign="middle">Linux x64</td>
    </tr>
    <tr>
      <td align="left" valign="middle">npm 启动 <a href="https://www.npmjs.com/package/onebis"><img src="https://img.shields.io/npm/v/onebis" alt="npm 版本"></a></td>
      <td align="left" valign="middle">已安装 Node.js 22.12 或更新版本</td>
    </tr>
    <tr>
      <td align="left" valign="middle"><a href="#从源码运行">源码运行</a></td>
      <td align="left" valign="middle">开发者</td>
    </tr>
  </tbody>
</table>

> 桌面安装包是否已签名、公证，以对应版本的 Release 说明为准：未签名的 macOS 版本可能提示“无法验证开发者”，未签名的 Windows 版本可能显示 SmartScreen 提示。请只从本仓库 Releases 下载，并核对同版本的 `SHA256SUMS`（macOS 用 `shasum -a 256 -c`，Linux 用 `sha256sum -c`）；校验只能确认文件与发布时一致，不能替代签名和公证。

### 一行命令启动

```bash
npx onebis
```

桌面版和 `npx onebis` 默认使用随机端口；源码开发模式默认使用 `8800`。MCP 使用固定的 `8790` 端口，方便 AI 客户端保存同一份配置。可以指定页面端口或稿件目录：

```bash
npx onebis --port 8800 --content-root "$HOME/Documents/onebis"
```

Windows PowerShell 可将 `$HOME/Documents/onebis` 换成自己的绝对路径。显式指定的稿件目录必须已经存在；不传 `--content-root` 且没有已保存目录时，Onebis 会使用 `~/Onebis`：目录不存在就创建，目录为空才复制虚构示例，随后保存这个稿件目录。

启动成功后，终端会输出带 `#access_token=…` 的完整本机地址，并用默认浏览器直接打开已解锁的工作台。页面用这个字符串换取 HttpOnly、`SameSite=Strict` 的一年期 Cookie，随后清除地址栏中的片段。

访问令牌在首次启动时生成并存入系统钥匙串，之后每次启动复用同一条，书签、刷新和重启都不用再输入；需要让脚本或自动化使用另一条令牌时，可以在启动前设置 `ONEBIS_DESK_TOKEN`。Desk API 使用 `Authorization: Bearer <令牌>`，它与 MCP 的 `ONEBIS_MCP_TOKEN` 相互独立。

只需要 MCP、不需要网页工作台时：

```bash
npx --package onebis onebis-mcp-server --content-root "$HOME/Documents/onebis"
```

### 从源码运行

需要 Node.js 22.12 或更新版本。

```bash
git clone https://github.com/vsymbol/onebis.git
cd onebis
npm ci
npm run studio
```

开发模式默认监听 [http://127.0.0.1:8800/](http://127.0.0.1:8800/)，启动后会自动用默认浏览器打开已解锁的页面；加 `--no-open`（`npm run studio -- --no-open`）只打印地址、不打开浏览器。按 `Ctrl+C` 停止页面和 MCP。端口占用、Windows 路径和目录权限见[常见问题](./docs/常见问题.md#启动与稿件目录)。

## 30 秒完成第一篇稿

第一次可以选择 X 或微博，这类短帖只需要正文。

1. 在左侧选择平台，点击“新建稿件”，填写管理标题和正文。
2. 停顿约一秒自动保存，也可以按 `Cmd+S`（Windows/Linux 为 `Ctrl+S`）立即保存。
3. 将阶段从“起草”切到“审校”。草稿可以预览，审校或发布阶段才能正式复制和导出。
4. 点击“复制正文”或对应平台的复制按钮，粘贴到平台后台，由你完成发布。
5. 实际发布后，将阶段切到“发布”，在稿件末尾的“发布记录”中填写链接；满七天后可以补充一周数据。

缺少标题、正文、封面、图片或视频时，字段旁会显示检查标记。[素材缺失处理](./docs/常见问题.md#提示图片封面或视频缺失)说明文件应放在哪里；版本恢复和完整界面见[稿件台](./docs/稿件台.md)。

进入审校后，“复制正文”得到的只有正文，不会混入管理标题、阶段、修订号或发布记录。公众号会保留标题、封面和正文格式；知乎与 Markdown 平台分别生成对应结构；视频稿生成发布说明，而不是口播或分镜。

## 支持的平台

“支持”指平台稿纸、字段校验、预览和对应导出；平台发布接口在路线图中。

<table>
  <thead>
    <tr>
      <th scope="col" align="left" valign="middle" width="280">平台</th>
      <th scope="col" align="left" valign="middle" width="140">稿件</th>
      <th scope="col" align="left" valign="middle" width="430">导出形式</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="left" valign="middle">公众号</td>
      <td align="left" valign="middle">长文</td>
      <td align="left" valign="middle">带配图的富文本</td>
    </tr>
    <tr>
      <td align="left" valign="middle">小红书</td>
      <td align="left" valign="middle">图文笔记</td>
      <td align="left" valign="middle">正文、话题与配图</td>
    </tr>
    <tr>
      <td align="left" valign="middle">公众号贴图</td>
      <td align="left" valign="middle">图文</td>
      <td align="left" valign="middle">正文与配图</td>
    </tr>
    <tr>
      <td align="left" valign="middle">知乎</td>
      <td align="left" valign="middle">回答或文章</td>
      <td align="left" valign="middle">带标题层级、引用和列表的富文本</td>
    </tr>
    <tr>
      <td align="left" valign="middle">X、微博、Threads、<br>Bluesky、Mastodon、即刻</td>
      <td align="left" valign="middle">短帖</td>
      <td align="left" valign="middle">纯文本；图片按平台字段准备</td>
    </tr>
    <tr>
      <td align="left" valign="middle">少数派、V2EX、掘金、小众软件</td>
      <td align="left" valign="middle">文章或帖子</td>
      <td align="left" valign="middle">Markdown</td>
    </tr>
    <tr>
      <td align="left" valign="middle">抖音、视频号</td>
      <td align="left" valign="middle">视频片单</td>
      <td align="left" valign="middle">视频、标题、说明、封面、话题和位置</td>
    </tr>
  </tbody>
</table>

每个平台的必填字段、素材限制和导出格式以编辑器及 `get_pipeline` 返回的规范为准。完整的[平台能力与数据边界](./docs/平台能力.md)逐项列出了导出、发布记录和直接发布的区别。

<p align="center">
  <img src="./docs/稿件台.png" width="900" alt="公众号稿件台，中间编辑标题、摘要、封面和正文，右侧显示手机端预览。">
</p>

## 功能现状与路线图

### 当前可用

- 16 个平台的稿纸、字段校验与预览
- 起草、审校、发布三阶段与版本历史
- 发布记录登记与一周数据回填
- MCP 接入与应用内模型
- 源码运行；桌面安装包与 `npx onebis` 已发布

### 开发中

- 平台账号登录
- 平台直接发布
- 发布排期

### 规划中

- 导入已有文章
- 多人协作与权限
- 团队共用部署

生图、剪片、埋点和统计不在当前产品范围内。

## 让自己的 AI 写稿

保持 Onebis 运行，把 MCP 接入 Cursor、Claude Code、Codex、Trae、VS Code 或其他支持 Streamable HTTP 的客户端。开发模式的默认地址是：

```text
http://127.0.0.1:8790/mcp
```

桌面版、`npx onebis` 和开发模式的 MCP 默认地址相同。手动改过 MCP 端口时，以启动终端或“MCP”页面显示的地址为准。通用配置：

```json
{
  "mcpServers": {
    "onebis": {
      "type": "http",
      "url": "http://127.0.0.1:8790/mcp",
      "headers": {
        "Authorization": "Bearer <MCP 令牌>"
      }
    }
  }
}
```

Codex 可以直接执行 `codex mcp add onebis --url http://127.0.0.1:8790/mcp`，再在 `~/.codex/config.toml` 的 Onebis 项中加入 `bearer_token_env_var = "ONEBIS_MCP_TOKEN"`，并让 Codex 进程持有同一个环境变量。

其他 HTTP 客户端可直接复制 MCP 页面生成的 `headers` 片段。

连接后先让 AI 调用 `health`，确认稿件目录；调用顺序、stdio 桥接、参数示例和 `ship` 发布记录见 [MCP 接入](./docs/MCP接入.md)。写入必须携带最新 `expectedRevision`；遇到 `conflict` 时重新读取，不能沿用旧修订号覆盖。

不想连接外部 AI，也可以在应用内配置模型后使用字段旁的“写稿”：[外部接口](./docs/外部接口.md) · [本机模型](./docs/本机模型.md)。

## 稿件与隐私

```text
你的稿件目录
├── <平台>/items/<编号>/content.json   正文与平台字段
├── <平台>/items/<编号>/assets/       图片与视频
├── <平台>/items/<编号>/item.json     阶段、日期与修订信息
└── platforms/<平台>/                 各平台账号资料
```

- **存储位置由你决定。** 一个目录就是全部内容，不依赖数据库。复制目录即可备份，也可以交给 Git、网盘或 Syncthing 同步。
- **没有遥测。** Onebis 不包含使用行为统计、崩溃上报或广告追踪。
- **云端模型单独看待。** 使用 DeepSeek、智谱 GLM、OpenRouter 等服务时，当前任务所需材料会发送给对应服务商；密钥保存在系统钥匙串中。
- **外部 MCP 客户端单独授权。** 连接 Onebis 的 AI 能读取和修改哪些稿件，取决于你使用的工具、连接配置和授权。
- **本机服务只监听回环地址。** 打开工作台的完整链接包含本地访问令牌，不要把它发给别人；网页写操作还会校验来源。不要把监听地址改成公网地址后直接暴露到互联网。

## 文档与开发

<table>
  <thead>
    <tr>
      <th scope="col" align="left" valign="middle" width="300">文档</th>
      <th scope="col" align="left" valign="middle" width="550">内容</th>
    </tr>
  </thead>
  <tbody>
    <tr>
      <td align="left" valign="middle"><a href="./docs/平台能力.md">平台能力与数据边界</a></td>
      <td align="left" valign="middle">各平台导出、发布记录、直接发布与数据流向</td>
    </tr>
    <tr>
      <td align="left" valign="middle"><a href="./docs/稿件台.md">稿件台</a></td>
      <td align="left" valign="middle">界面、平台字段、版本、技能和 MCP 控制台</td>
    </tr>
    <tr>
      <td align="left" valign="middle"><a href="./docs/MCP接入.md">MCP 接入</a></td>
      <td align="left" valign="middle">宿主配置、工具顺序、参数示例、修订号和发布记录</td>
    </tr>
    <tr>
      <td align="left" valign="middle"><a href="./docs/常见问题.md">常见问题</a></td>
      <td align="left" valign="middle">启动、端口、目录权限、导出、AI 错误、备份和隐私</td>
    </tr>
    <tr>
      <td align="left" valign="middle"><a href="./docs/外部接口.md">外部接口</a></td>
      <td align="left" valign="middle">DeepSeek、智谱 GLM、OpenRouter 与 Ollama</td>
    </tr>
    <tr>
      <td align="left" valign="middle"><a href="./docs/本机模型.md">本机模型</a></td>
      <td align="left" valign="middle">Apple Silicon 上的 MLX 模型准备与运行</td>
    </tr>
    <tr>
      <td align="left" valign="middle"><a href="./examples/README.md">示例内容</a></td>
      <td align="left" valign="middle">随包虚构稿件和图片的使用范围</td>
    </tr>
    <tr>
      <td align="left" valign="middle"><a href="./CHANGELOG.md">更新记录</a></td>
      <td align="left" valign="middle">各版本的用户可见变化与尚未覆盖的平台</td>
    </tr>
    <tr>
      <td align="left" valign="middle"><a href="https://deepwiki.com/vsymbol/onebis">DeepWiki</a></td>
      <td align="left" valign="middle">让 AI 检索仓库代码与文档</td>
    </tr>
    <tr>
      <td align="left" valign="middle"><a href="./CONTRIBUTING.md">参与开发</a></td>
      <td align="left" valign="middle">欢迎提交 PR；依赖、测试、验收命令、桌面构建和项目结构</td>
    </tr>
  </tbody>
</table>

## 联系方式

问题与建议请提交到 [Issues](https://github.com/vsymbol/onebis/issues)。安全问题和[行为准则](./CODE_OF_CONDUCT.md)相关的私密报告请使用 [GitHub 私密漏洞报告](https://github.com/vsymbol/onebis/security/advisories/new)。

## English

Onebis is an open-source, self-hosted workspace for multi-platform manuscript management and marketing. It covers 16 content platforms, including WeChat Official Accounts, RedNote, Zhihu, X, and Douyin, with platform-specific fields and previews, local version history, format-aware export, and publishing records kept next to each manuscript.

**Version 0.1.1 is available on npm and GitHub Releases.** macOS builds are Developer ID signed and Apple notarized; Windows builds are currently unsigned. Download from [Releases](https://github.com/vsymbol/onebis/releases), run `npx onebis` with Node.js 22.12 or later, or install from source:

```bash
git clone https://github.com/vsymbol/onebis.git
cd onebis
npm ci
npm run studio
```

The desk opens the complete local URL with an `#access_token=` fragment in your default browser at startup. The token is created once, kept in the system keychain and reused on later launches, so bookmarks and refreshes stay unlocked; `--no-open` only prints the URL. The development server defaults to port `8800`, while the MCP endpoint stays at `http://127.0.0.1:8790/mcp` and requires its own bearer token.

Manuscripts live in a plain content directory without a database; Onebis has no telemetry. Detailed user and MCP documentation is currently in Chinese.

## 许可证

代码以 [Apache-2.0](./LICENSE) 发布，示例以 [CC0](./examples/LICENSE) 发布。第三方组件与图标许可见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)，版权归属见 [NOTICE](./NOTICE)。平台标识归各自所有者。
