<div align="center">
  <img src="./web/public/app-icon.png" alt="" width="128">
  <h1>
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="./docs/media/onebis-wordmark-dark.png">
      <img src="./docs/media/onebis-wordmark.png" alt="onebis" width="220">
    </picture>
  </h1>
  <p><strong>Multi-platform manuscript management and marketing workspace</strong><br><sub>WeChat Official Accounts · RedNote · Zhihu · X · Douyin and 16 platforms</sub></p>
  <p>
    <a href="https://github.com/vsymbol/onebis/actions/workflows/ci.yml"><img src="https://github.com/vsymbol/onebis/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-FSL--1.1--ALv2-blue.svg" alt="FSL-1.1-ALv2 license"></a>
    <a href="https://github.com/vsymbol/onebis/releases"><img src="https://img.shields.io/github/v/release/vsymbol/onebis" alt="GitHub Release"></a>
    <a href="https://codecov.io/gh/vsymbol/onebis"><img src="https://img.shields.io/codecov/c/github/vsymbol/onebis" alt="Unit and integration test coverage"></a>
  </p>
  <p>
    <a href="#download-and-install"><img src="https://img.shields.io/badge/platform-macOS%20%7C%20Windows%20%7C%20Linux-4B5563" alt="Supported platforms: macOS, Windows, Linux"></a>
    <a href="./docs/MCP接入.md"><img src="https://img.shields.io/badge/MCP-Streamable%20HTTP-6D28D9" alt="MCP Streamable HTTP"></a>
    <a href="./CONTRIBUTING.md"><img src="https://img.shields.io/badge/PRs-welcome-brightgreen.svg" alt="PRs welcome: submit an Issue or PR"></a>
  </p>
  <p><sub><a href="#core-capabilities">Core capabilities</a> · <a href="#quick-start">Quick start</a> · <a href="#status-and-roadmap">Status</a> · <a href="#supported-platforms">Platforms</a> · <a href="#write-with-your-ai">MCP</a> · <a href="#manuscripts-and-privacy">Data &amp; privacy</a> · <a href="./README.md">中文</a></sub></p>
</div>

<p align="center">
  <img src="./docs/media/今日.png" width="900" alt="onebis Today, with four key tiles for Total manuscripts, In progress, Awaiting publish and Published above a white panel showing format, update and publishing metrics with the platform list.">
</p>

onebis is a source-available (Fair Source), self-hosted multi-platform manuscript management and marketing workspace.

It is built for creators, operations teams and marketers: manage manuscripts for multiple platforms in one workspace, check content against each platform's fields and preview, then record the publishing link and one-week stats back into the same manuscript. Planning, manuscripts and publishing records no longer live in separate dashboards.

<div align="center">

https://github.com/user-attachments/assets/a1207b9a-3f4f-4a6c-9b6a-ab9ac5460c69

<sub>onebis launch film (60 s) · <a href="https://github.com/vsymbol/onebis/releases/latest/download/launch-film.mp4">Download MP4</a> · Music: <a href="https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1600022">Inspired</a> by Kevin MacLeod, <a href="https://creativecommons.org/licenses/by/4.0/">CC BY 4.0</a></sub>

</div>

## Core capabilities

1. **Unified manuscript management**<br>Store manuscripts for multiple platforms in one place, with version history and platform-specific adaptation.
2. **Multi-platform adaptation**<br>Covers 16 platforms including WeChat Official Accounts, RedNote, Zhihu, X and Douyin, checking each manuscript against that platform's fields and format.
3. **Publishing workflow**<br>Prepare body text and assets per platform, record publishing links and fill in one-week stats; direct publishing / scheduling and platform account sign-in are on the roadmap.
4. **Source-available and self-hosted**<br>FSL-1.1-ALv2 (Fair Source): you can deploy and modify the full source on your own; redistribution as a competing product or service is not permitted; each release converts to Apache-2.0 two years after publication. Manuscripts are stored as plain files with no database server.
5. **AI content collaboration**<br>Connect Cursor, Claude Code, Codex and more through MCP, or use DeepSeek, Zhipu GLM, OpenRouter or a local model inside the app.
6. **Marketing workflow support**<br>Planning, manuscripts, publishing records and stats live in one directory, so individuals and teams share the same workflow.

## Who it is for

- **Independent content creators**: manage multi-platform manuscripts and versions in one place.
- **Social media operators**: coordinate multi-platform manuscripts and publishing records.
- **Marketing and growth teams**: keep planning, manuscripts and publishing data together.
- **Developers**: build on the source code to connect your own models, internal systems or automation.

> **First public release status:** 0.1.0 is published on npm and GitHub Releases; the latest version is 0.2.0. macOS builds are Developer ID signed and notarized; Windows and Linux builds are unsigned. The installer links below and `npx onebis` are available; you can also start from [source](#run-from-source).

## Quick start

### Download and install

| Option | Environment |
| --- | --- |
| [macOS Apple Silicon build](https://github.com/vsymbol/onebis/releases) | Macs with Apple silicon |
| [macOS Intel build](https://github.com/vsymbol/onebis/releases) | Macs with Intel chips |
| [Windows installer](https://github.com/vsymbol/onebis/releases) | Windows x64 |
| [Linux AppImage](https://github.com/vsymbol/onebis/releases) | Linux x64 |
| npm [![npm version](https://img.shields.io/npm/v/onebis)](https://www.npmjs.com/package/onebis) | Node.js 22.12 or later |
| [Run from source](#run-from-source) | Developers |

> Signing and notarization follow the release notes for each version: an unsigned macOS build may show "cannot verify the developer"; an unsigned Windows build may show a SmartScreen warning. Download only from this repository's Releases and verify `SHA256SUMS` for the same version (macOS: `shasum -a 256 -c`, Linux: `sha256sum -c`). A checksum only confirms that the file matches what was published; it does not replace signing or notarization.

### One-line start

```bash
npx onebis
```

The desktop app and `npx onebis` use a random port by default; source development defaults to `8800`. MCP uses the fixed port `8790` so AI clients can keep one configuration. You can also set the web port or the content directory:

```bash
npx onebis --port 8800 --content-root "$HOME/Documents/onebis"
```

In Windows PowerShell, replace `$HOME/Documents/onebis` with your own absolute path. An explicitly provided content directory must already exist. Without `--content-root` and a saved directory, onebis uses `~/onebis`: it creates the directory if missing, copies the example manuscripts only when the directory is empty, and then saves that content directory.

After startup, the terminal prints the complete local URL with an `#access_token=…` fragment and opens the unlocked workspace in your default browser. The page exchanges the fragment for a one-year HttpOnly, `SameSite=Strict` cookie and then clears the fragment from the address bar.

The access token is generated on first launch and kept in a local token file in the current user's config directory (readable and writable only by the current system user). Later launches reuse it, so bookmarks, refreshes and restarts stay unlocked. To use a separate token for scripts or automation, set `ONEBIS_DESK_TOKEN` before launch. The Desk API uses `Authorization: Bearer <token>` and is independent from MCP's `ONEBIS_MCP_TOKEN`.

If you only need MCP and not the web workspace:

```bash
npx --package onebis onebis-mcp-server --content-root "$HOME/Documents/onebis"
```

### Run from source

Requires Node.js 22.12 or later.

```bash
git clone https://github.com/vsymbol/onebis.git
cd onebis
npm ci
npm run studio
```

Development mode listens on [http://127.0.0.1:8800/](http://127.0.0.1:8800/) and opens the unlocked page in your default browser at startup; `--no-open` (`npm run studio -- --no-open`) only prints the address. Press `Ctrl+C` to stop the web page and MCP. For port conflicts, Windows paths and directory permissions, see the [FAQ](./docs/常见问题.md#启动与稿件目录).

## Complete your first manuscript in 30 seconds

For a first try, pick X or Weibo — short posts like these only need body text.

1. Pick a platform on the left, click "New manuscript", and fill in the management title and body.
2. Pause for about a second to auto-save, or press `Cmd+S` (`Ctrl+S` on Windows/Linux) to save immediately.
3. Switch the stage from "Draft" to "Review". Drafts can be previewed, but only Review or Published manuscripts can be copied and exported.
4. Click "Copy full text" or the platform's copy button, paste into the platform's editor, and publish yourself.
5. After publishing, switch the stage to "Published" and fill in the link under "Publishing record" at the end of the manuscript; after seven days you can add one-week stats.

When the title, body, cover, images or video are missing, a check mark appears next to the field. See [handling missing assets](./docs/常见问题.md#提示图片封面或视频缺失) for where files belong, and the [manuscript desk](./docs/稿件台.md) for version restore and the full UI.

In Review, "Copy full text" copies only the manuscript content — no management title, stage, revision or publishing record. WeChat Official Accounts keep the title, cover and body formatting; Zhihu and Markdown platforms generate their own structures; video manuscripts generate a publishing brief instead of a spoken script or storyboard.

## Supported platforms

"Supported" means a platform-specific manuscript form, field validation, preview and export; platform publishing APIs are on the roadmap.

| Platform | Manuscript | Export |
| --- | --- | --- |
| WeChat Official Accounts | Long-form article | Rich text with images |
| RedNote | Image-text note | Body, hashtags and images |
| WeChat Official Accounts image post | Image-text | Body and images |
| Zhihu | Answer or article | Rich text with heading levels, quotes and lists |
| X, Weibo, Threads, Bluesky, Mastodon, Jike | Short post | Plain text; images prepared according to platform fields |
| SSPAI, V2EX, Juejin, Appinn | Article or post | Markdown |
| Douyin, WeChat Channels | Video slate | Video, title, description, cover, hashtags and location |

The editor and the specification returned by `get_pipeline` are authoritative for each platform's required fields, asset limits and export format. The full [platform capabilities and data boundaries](./docs/平台能力.md) doc lists the differences between export, publishing records and direct publishing.

<p align="center">
  <img src="./docs/media/稿件台.png" width="900" alt="WeChat Official Accounts manuscript desk: title, summary, cover and body in the middle, with a mobile preview on the right.">
</p>

## Status and roadmap

### Available now

- Platform forms, field validation and preview for 16 platforms
- Draft, Review and Published stages with version history
- Publishing records and one-week stats
- MCP integration and in-app models
- Run from source; desktop installers and `npx onebis` are published

### In progress

- Platform account sign-in
- Direct publishing to platforms
- Publishing schedule

### Planned

- Import existing articles
- Multi-user collaboration and permissions
- Shared team deployment

Image generation, video editing, tracking and analytics are out of scope for now.

## Write with your AI

Keep onebis running and connect MCP to Cursor, Claude Code, Codex, Trae, VS Code or any client that supports Streamable HTTP. The default address in development mode is:

```text
http://127.0.0.1:8790/mcp
```

The desktop app, `npx onebis` and development mode share the same default MCP address. If you changed the MCP port, use the address shown in the terminal or on the "MCP" page. Generic configuration:

```json
{
  "mcpServers": {
    "onebis": {
      "type": "http",
      "url": "http://127.0.0.1:8790/mcp",
      "headers": {
        "Authorization": "Bearer <MCP token>"
      }
    }
  }
}
```

For Codex, run `codex mcp add onebis --url http://127.0.0.1:8790/mcp`, add `bearer_token_env_var = "ONEBIS_MCP_TOKEN"` to the onebis entry in `~/.codex/config.toml`, and make sure the Codex process has the same environment variable.

Other HTTP clients can copy the `headers` snippet generated on the MCP page.

After connecting, ask the AI to call `health` first to confirm the content directory; see [MCP integration](./docs/MCP接入.md) for call order, stdio bridging, parameter examples and `ship` publishing records. Writes must carry the latest `expectedRevision`; on `conflict`, re-read instead of overwriting with an old revision.

If you'd rather not connect external AI, configure a model in the app and use "Write" next to a field: [external APIs](./docs/外部接口.md) · [local models](./docs/本机模型.md).

## Manuscripts and privacy

```text
your content directory
├── <platform>/items/<id>/content.json   body and platform fields
├── <platform>/items/<id>/assets/        images and videos
├── <platform>/items/<id>/item.json      stage, dates and revision info
└── platforms/<platform>/                per-platform account profiles
```

- **You choose where data lives.** One directory is the whole workspace; manuscripts are stored as plain files, and caches such as the search index rebuild automatically when removed. Copy the directory to back it up, or sync it with Git, cloud storage or Syncthing.
- **No telemetry.** onebis has no usage analytics, crash reporting or ad tracking.
- **Cloud models are separate.** When you use DeepSeek, Zhipu GLM, OpenRouter or similar services, the material needed for the current task is sent to that provider; API keys are kept in the system keychain.
- **External MCP clients are authorized separately.** Which manuscripts a connected AI can read or change depends on the tools, connection configuration and permissions you grant.
- **The local service only listens on loopback.** The full workspace URL contains a local access token — do not share it. Web writes also verify the request origin. Do not expose the service to the public internet.

## Docs and development

| Document | Contents |
| --- | --- |
| [Platform capabilities and data boundaries](./docs/平台能力.md) | Export, publishing records, direct publishing and data flow per platform |
| [Manuscript desk](./docs/稿件台.md) | UI, platform fields, versions, skills and the MCP console |
| [MCP integration](./docs/MCP接入.md) | Client configuration, tool order, parameter examples, revisions and publishing records |
| [FAQ](./docs/常见问题.md) | Startup, ports, directory permissions, export, AI errors, backup and privacy |
| [External APIs](./docs/外部接口.md) | DeepSeek, Zhipu GLM, OpenRouter and Ollama |
| [Local models](./docs/本机模型.md) | MLX model setup and running on Apple silicon |
| [Example content](./examples/README.md) | Scope of the bundled example manuscripts and images |
| [Changelog](./CHANGELOG.md) | User-visible changes and platforms not yet covered in each version |
| [DeepWiki](https://deepwiki.com/vsymbol/onebis) | Let AI search the repository's code and docs |
| [Contributing](./CONTRIBUTING.md) | PRs welcome; dependencies, tests, verification commands, desktop builds and contribution rules |

## Commercial support & sponsorship

onebis is developed and maintained by 赤峰松山区帷幄信息技术工作室. Custom development, MCP and internal system integration, deployment and migration, and technical support are quoted per project. Email [vweiwo@163.com](mailto:vweiwo@163.com) with your use case, requirements and timeline. If onebis is helpful to you, you can also support its ongoing maintenance through the Sponsor button at the top of the repository, or scan the Alipay code below.<br><img src="./docs/media/sponsor-alipay.png" width="220" alt="Alipay payment code">

Please file questions and suggestions under [Issues](https://github.com/vsymbol/onebis/issues). For security reports and private reports about the [Code of Conduct](./CODE_OF_CONDUCT.md), use [GitHub private vulnerability reporting](https://github.com/vsymbol/onebis/security/advisories/new).

## License

Code is released under [FSL-1.1-ALv2](./LICENSE) (Fair Source, source-available; each release converts to Apache-2.0 two years after publication) and example content under [CC0](./examples/LICENSE). See [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md) for third-party components and icons and [NOTICE](./NOTICE) for copyright attribution. Platform marks belong to their respective owners.