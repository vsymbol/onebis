# 参与 onebis 开发

onebis 的 npm 包名为 `onebis`。开发者可以在本目录安装依赖、运行单元测试并打开本地预览。源码开发时，未配置 `STUDIO_CONTENT_ROOT` 且没有已保存目录，页面会读取包内 `examples/` 示例目录。生产启动器和桌面应用在没有已保存目录时使用 `~/onebis`，只在该目录为空时复制示例，再把它保存为当前稿件目录。自动化测试会把示例复制到临时目录，并始终通过 `STUDIO_CONTENT_ROOT` 读取。

```bash
npm ci
npx lefthook install
npm run setup:python
npm test
npm run studio
```

`npm test` 会先执行完整构建，再运行单元测试与网页功能/集成测试。生产服务和 MCP 伴随进程的测试会启动真实入口，因此干净检出后也能直接运行，不依赖上一次留下的 `dist/`。

`npm run verify` 是本地唯一质量入口，与 CI 的 `Verify and package` 执行同一组检查：类型、ESLint、内容路径、中文标点、单元与功能/集成测试、模块边界与入口可达性、未使用代码、依赖漏洞、新手 MCP 全流程、打包安装检查与密钥扫描。密钥扫描调用 betterleaks 1.9.0（macOS 可 `brew install betterleaks`，其他系统从 GitHub Releases 安装 1.9.0 并确保 `betterleaks` 在 PATH 中），配置在 `.betterleaks.toml`。`npm run check:package` 会重新构建、生成 tarball，把它安装到临时目录，并通过真实 MCP HTTP 与 stdio 连接检查工具列表。上述命令都不读取你的正式稿件或模型密钥。

图像接缝检查（`tests/core/figureSeams.test.ts`）与桌面图标脚本共用仓库根目录的 `.venv`，依赖版本固定在 `requirements-dev.txt`（Pillow 11.3）。`npm run setup:python` 会创建虚拟环境并安装依赖，已就绪时直接跳过；`npm test` 的 `pretest` 和 `ci` 工作流执行的是同一条命令。测试与 `icons:desktop`、`check:icons:desktop` 优先使用 `.venv` 里的解释器，也可以用环境变量 `ONEBIS_PYTHON` 指定已有的 Python 3.9+。

验证新手 MCP 全流程时，运行 `npm run verify:onboarding`（已包含在 `npm run verify` 中）。该命令会创建临时空稿件目录，启动随机端口的本机服务，通过真实 MCP 协议完成新建、保存、审校、导出和发布记录登记，再读取 Desk API 核对同一篇稿件；结束后清理进程和临时目录，不读写正式稿件。

首次运行浏览器用例前，执行 `npx playwright install chromium` 安装浏览器。测试服务会先构建网页和 MCP 服务，再用 `bin/onebis-studio.mjs` 启动真实生产入口，不需要在每次运行前手动执行 `npm run build`。网页使用 `e2e` 构建模式，只额外保留内部 `/__ui` 组件页；其余代码与正式发布包一样经过生产构建。Playwright 会为网页和 MCP 分别申请空闲回环端口，测试请求统一从 `baseURL` 派生，不要求固定的 `8802`、`8803` 端口空闲。

## 测试分层

- 核心规则、仓库边界（根目录清单与公开文档）、服务端接口和真实进程测试放在 `tests/`（`tests/web` 之外），由 Vitest 的 Node 项目运行。
- `tests/web/**/*.test.{ts,tsx}` 是网页功能与集成测试：使用 Vitest + happy-dom + React Testing Library + MSW + user-event，渲染真实组件和 provider，只通过 MSW 模拟 HTTP 边界，不替换业务模块。稳定且排查成本高的页面流程优先下沉到这里，不要继续堆到 Playwright e2e。
- `tests/e2e` 只保留跨浏览器/视觉、真实服务进程联动和输入性能这类必须走真实浏览器的链路。Codecov 只汇总 Vitest 覆盖率，不合并 Playwright e2e 覆盖率。
- 共享测试设施在 `tests/web/setup.ts` 与 `tests/web/helpers/`：setup 统一 cleanup、重置 MSW handlers、恢复中文 locale 并清理 localStorage，测试文件不要再重复注册 `cleanup()` 或重置 locale。页面统一用 `renderWithProviders` 渲染，接口用 `server.use(...)` 补充 handler，SSE 用 `helpers/sse.ts`。

## 推送前检查与浏览器用例

- 首次检出或重建子模块后执行一次 `npx lefthook install`，安装仓库自带的 Git 钩子（配置在 `lefthook.yml`）。每次 `git push` 前会运行 `npm run verify`；改动命中 `web/`、`electron/` 或 `tests/e2e/` 时，还会运行 `@smoke` 浏览器子集（约 3 分钟）。只改文档等非运行时文件时自动跳过浏览器子集。
- `git push --no-verify` 只作为确有原因时的例外，不是常规流程。
- 改动使用短生命周期分支提 PR，等 `ci-required` 通过后再合并；不要直接推送到 `main`。分支上的旧 CI 运行会自动取消，`main` 上每次运行保留完整记录。
- 浏览器用例命令：`node scripts/run-e2e.mjs --grep @smoke` 跑冒烟子集；`npm run test:e2e -- --shard=1/3`、`2/3`、`3/3` 对应 CI 的 3 个分片。`@smoke` 使用 Playwright 原生 tag 标记：新增高风险链路或修浏览器 bug 时补一条，不另建测试清单。
- 测试里不要用 `waitForTimeout`（ESLint 会拦，`typing-perf.spec.ts` 的采样预热除外）。等待交互结果用 `expect.poll`、`expect(locator)`、`waitForResponse`，或 `tests/e2e/motion.ts` 的 `settleAnimations`、`settleLayout`、`settleBox`、`settleScroll`。动画与过渡类用例显式声明 `reducedMotion: 'no-preference'`，其余默认在减少动效下运行。
- 截图断言只吸收字体抗锯齿等平台细微差异，不要靠重录基线让 diff 消失；界面确实变化时，在 macOS 27 / arm64 上重录并提交基线。
- CI 对失败用例重试一次并保留 trace，重试后才通过的用例仍会被判为失败并标红。遇到 flaky 用例，24 小时内修掉根因，来不及就先用 `test.fixme` 标注并记 issue，不要靠反复重跑等它变绿。

## 界面中文文案

界面中文文案按下面规则写，改动后运行 `npm run check:copy-punctuation`：

- 空态：只陈述事实，动作交给按钮。主空态（可新建或产生的对象）用「还没有」，只读记录、字段值、计数位用「暂无」。
- 按钮：优先二到四个字，动词开头；需要说明后果时可放宽到六到八字。用新建、删除、保存、复制、采用、重试、切换、填入、导出、发布。
- Toast：一行，先结果，逗号接下一步，句末不加句号。成功结果不加「请」。正例：已复制，粘贴到正文末尾。
- 确认框：写清做什么、能否恢复、已发布内容会怎样。删除按钮写「删除稿件」或「删除」。
- 错误提示：写成一句，「结果，请下一步」，句末不加句号。正例：加载失败，请重试；API 密钥验证未通过，请检查后重新填写。失败写「失败」「未通过」，不改写成「没有……成功」。紧邻重试按钮的短状态可以只写结果，例如「保存失败」。
- 标点：中文用全角标点；单句提示不加句号；两句及以上说明加句号；数字与中文之间留空格，例如「共 12 篇」「3 个话题」。
- 状态词：已／未 + 动词；能力受限用「无法」；查找失败用「未找到」；超限用「已达上限」。
- 否定：一句最多一个否定；双重否定改肯定。
- 工程词：面向作者的界面不写工件、落盘、解析、门禁、注入、元数据。分别写附件、保存、无法读取、审校、加入、附加信息。
- 术语：稿件、正文、配图、附件、账号、操作记录、模板、提案各只用一个词。作者界面用「平台」，不写「产线」或「渠道」；开发文档和接口字段可以保留「渠道」。采用生成结果用「采用」，不写「采纳」或「接受」。丢弃未保存内容或提案用「丢弃」。
- 平台对象名只用于栏目标签和导航。文章、笔记、片单、短帖这类词不进入正文、按钮和空态，这些位置一律写「稿件」。
- 英文对应：附件写 Attachments，不写 Artifacts；操作记录写 Activity。
- 信息密度：同一任务只在界面出现一次；列表行内能说清的状态，不另开重复区块。页面副标题只补充标题没有的信息，不复述排序或内部逻辑。

`npm run check:copy-punctuation` 扫描网页源码（含字符串、模板串和 JSX 文本）、API 文案，以及会显示在界面里的引擎提示。单句提示不得以「。」结尾，不得用「。请」把下一步另起一句，并拦截「没有加载成功」「没有通过验证」「没有生成内容」等已淘汰说法。MCP 工具说明（`src/channels`）和写给模型的提示词不在检查范围；提示词常量（如 `CONTINUE_INSTRUCTION`）按常量名跳过。

## 行为准则与贡献许可

参与 Issues、Pull Request 和其他协作前，请阅读并遵守[行为准则](CODE_OF_CONDUCT.md)。项目代码按 [FSL-1.1-ALv2](LICENSE) 发布；除非提交时明确说明另有许可，你提交到本仓库的内容按 FSL-1.1-ALv2 授权。请只提交你有权贡献的内容；如果提交包含第三方素材，请写明来源和许可，并按 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 的现有做法补充署名。

## 生产启动与桌面安装包

`npm run build` 先把网页构建到 `dist/web`，再编译 MCP 与本地 API。`npm start` 运行生产模式，默认使用随机可用端口并关闭自动打开浏览器；`node bin/onebis-studio.mjs --port 8800` 可以指定页面端口。`npx onebis` 使用同一个启动器；未指定稿件目录且没有已保存设置时，按前述规则初始化 `~/onebis`。

桌面应用使用 Electron，主进程在 `electron/main.mjs`，通过 `ELECTRON_RUN_AS_NODE` 启动同一个本地服务。打包命令：

```bash
npm run dist:mac -- --arm64
npm run dist:win
npm run dist:linux
```

产物写入 `release/`。electron-builder 要求固定 Electron 版本；升级时同步修改 `package.json` 与 `electron-builder.yml`。桌面产物的真实写入验收使用 `npm run smoke:desktop -- <可执行文件路径>`；该命令会从隔离临时目录启动应用，检查本地访问认证、无边框窗口的标题带与拖动区、稿件保存、修订号冲突和正常退出。macOS 发布包需要 Developer ID Application 签名与 Apple 公证，Windows 和 Linux 安装包保持未签名；具体验证范围以对应版本的发布说明为准。

自动化测试、截图或后台验收启动桌面应用时加 `--background`（或设置 `ONEBIS_DESKTOP_BACKGROUND=1`）：窗口保持隐藏，应用不进入前台、不抢焦点，本地服务与调试端口照常可用；带 `--remote-debugging-port` 或独立 `--user-data-dir` 的测试启动会自动进入这一模式。`npm run smoke:desktop` 已默认使用后台模式，直接双击或 `electron .` 正常启动仍会显示窗口。

### 桌面图标

`assets/icons/app-icon-1536.png` 是唯一图标母版：1536×1536 的 AI 原始高清图。生成脚本从母版居中裁到 1216×1216 再缩成 1024×1024，按书封蓝与纸白底的色度差去掉底色，得到只保留书封蓝 `ob`、背景透明的 `web/public/app-icon.png`（主体约占画面宽 77%、高 59%），供网页 favicon、平台栏收起态、设置页、预览空态与 README 使用；同一张保留纸白底的 1024 图再按三端各自的圆角规格生成桌面图标。不要手工修改派生图；替换母版后运行：

```bash
npm run icons:desktop
npm run check:icons:desktop
```

生成结果包括透明底网页图标 `web/public/app-icon.png`、Windows 多尺寸 `electron/app-icon.ico`、Linux 的 512 像素 `electron/app-icon-linux.png`、传统 macOS 的 `electron/app-icon.icns`，以及 Icon Composer 的满幅图层 `assets/icons/Icon.icon/Assets/mark.png`。`icon.json` 是 macOS 材质和外观配置的源文件，不通过脚本重写。不要把同一张图再复制成 `electron/app-icon.png` 或第二套平台资源；页面里的缩略图、设置页、预览空态与 README 都不要改用带纸白底的桌面图标，桌面图标也不要换成透明底。

图标母版与 macOS Icon Composer 源包都放在 `assets/icons/`，不属于构建产物，也不随应用打包；electron-builder 的 `mac.icon` 直接引用该目录。仓库根目录的 `build/` 只作为被忽略的构建输出路径，不再存放任何图标资源。

平台栏展开时品牌行居中放文字标，不放应用图标；收起成窄轨后换回居中的 24 像素 `app-icon.png` 图标，仍可点击回今日。小写 `onebis` 六字母标由 `one` 正文色和 `bis` 书封蓝组成，字重 700、字距 -0.055em，字号令牌在 `theme.css`（启动幕 72 像素、平台栏 16 像素）。平台栏和启动幕共用 `web/src/components/Wordmark.tsx`；README 顶部用同一套字重、字距渲染的透明 PNG `docs/media/onebis-wordmark.png`，深色模式换 `docs/media/onebis-wordmark-dark.png`。这两张图只给 README 用，不进 `web/public/`，也不进入网页构建。更新文字标或相关令牌后运行标准生成与校验命令：

```bash
npm run wordmark:readme
npm run check:wordmark:readme
```

生成脚本通过 Playwright Chromium 打开 `web/wordmark.html`，直接渲染真实 `Wordmark` 组件与 `theme.css` 令牌并输出浅色、深色两张 PNG，不再手工重拍；校验命令会在临时目录重新渲染并逐像素比对。该流程与浏览器用例共用 Chromium，首次运行前需执行 `npx playwright install chromium`，CI 的浏览器任务也会运行校验。不要另画矢量轮廓或改用另一套字体。

生成脚本使用 Python 3 和 Pillow，版本要求与图像接缝检查相同。ICNS 只在 macOS 上通过 `iconutil` 更新；在其他系统运行生成命令会保留已有 ICNS。编译 `Icon.icon` 需要 Xcode 26 及以上，因此 macOS 发布作业使用 `macos-26-intel` 和 Apple Silicon 的 `macos-26` 运行器。`tests/server/pluginLayout.test.ts` 会执行一致性检查，并核对 ICO 尺寸、ICNS 类型、Linux PNG 尺寸和打包引用；只替换某一份生成图而没有更新母版或其他平台产物时，测试会失败。

## 产品边界与进度

README 的安装表、平台表和“功能现状与路线图”说明当前能力与发布状态。写文档和提 PR 时保留这些边界，不要把计划中的能力写成已有能力，也不要把尚未在对应系统启动验证的安装包写成已验证。

其他平台登录、直接发布和排期在计划中。多人协作要先有服务端部署形态，包括账号体系、权限和并发编辑；把监听地址改成 `0.0.0.0` 不构成多人协作。

## 文档边界

用户文档放在 `docs/`，由 [README.md](README.md) 的文档表索引；每个文件都要在 README 或 CONTRIBUTING 中被引用。`docs/` 只放面向使用者、贡献者和维护者的公开文档，且只描述用户可见的行为、使用方式、公开接口和公开配置格式。

不要把内部定位、渠道规范、宣传策略、设计提案、文案取舍、动效审视、决策过程、未公开规划、发布密钥或内部维护流程写进公开文档和源码注释。需要保留这类推演时，放到内部文档，不要放进本仓库。更新前端依赖后，请核对 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 中浏览器端库的许可清单，确保版本与许可文本仍然对应。

## 贡献约束

### 网页依赖预构建

`web/vite.config.ts` 的 `optimizeDeps` 关闭了依赖自动发现（`noDiscovery: true`）。网页源码直接 import 的第三方 JS 依赖必须同步列进 `optimizeDeps.include`（CSS 不用列）：漏列时开发模式会直接加载依赖源码，依赖 CJS 子包的库会因缺少命名导出导致页面白屏。`tests/web/viteOptimizeDeps.test.ts` 会核对源码 import 与这份名单一致。

### 保存与冲突

所有渠道的正文保存、修订号检查、跨进程文件锁、版本快照、SSE 失效、三路合并、冲突恢复、阶段切换和发布记录重试都是共用能力，统一复用 `src/core`、`web/src/editor` 与 `web/src/lib` 中的现有实现。各渠道只提供自己的字段补丁和校验规则，不要复制保存队列、锁、修订检查或事件订阅；外部编辑器仍可直接修改稿件，读取时以 `content.json` 的实际内容计算修订号。网络文件系统不一定支持锁目录语义，稿件目录应使用本机磁盘。

修改保存、合并或冲突恢复后，至少运行 `tests/web/manuscriptMerge.test.ts`、`tests/web/manuscriptSaveQueue.test.ts`、`tests/server/revision.test.ts` 与相关的 `tests/e2e/writingExperience.spec.ts` 场景。

### 新增稿件平台

1. 在平台注册和分组位置登记新平台，补齐发布出口、字段声明与导出文案。
2. 按内容形态复用现有的稿件文档、编辑器适配器与保存队列；只有正文结构确实不同，才增加新的编辑器适配器。
3. 补齐字段校验、导出文本、预览、媒体规则和平台资料目录。
4. 运行 `tests/server/createManuscript.test.ts` 的全平台注册检查与 `tests/e2e/writingExperience.spec.ts` 的全渠道矩阵，并补充该平台的字段、预览、媒体和导出测试。

### 本机访问安全

Desk 只监听本机回环地址；写接口必须同时校验本机页面来源（`Origin`）与有效访问令牌，MCP 与 Desk 令牌保持独立。不要在源码中增加跳过认证或来源校验的开关，不要把令牌写入 `localStorage`、日志或稿件目录，也不要让开发服务器的调试路由绕过统一的本地服务中间件。浏览器使用 HttpOnly、`SameSite=Strict` Cookie，脚本使用 `Authorization: Bearer`；具体令牌文件位置与权限见 README、SECURITY 和常见问题。修改认证相关代码后运行 `tests/server/deskAuth.test.ts` 与 `tests/server/mcpCompanionToken.test.ts`。

## 本机模型与外部接口

本机大语言模型的硬件环境要求与权重准备步骤详见 [docs/本机模型.md](docs/本机模型.md)。DeepSeek、智谱 GLM、OpenRouter 与本地 Ollama 的参数配置详见 [docs/外部接口.md](docs/外部接口.md)。

## 发布

维护者在干净提交上运行 `npm run verify`、`npm run verify:onboarding`、`npm run check:package` 和相关浏览器用例，通过标签工作流完成版本发布。发布前同步版本清单与 `CHANGELOG.md`；发布后更新 README 与 `llms.txt` 中已经公开的状态说明，不把计划中的能力写成已发布能力。

发版时 `release.yml` 会把上一版 Release 的 `launch-film.mp4` 附件带到新版本，README 的「下载 MP4」链接指向它。换新宣传片时，把新片以 `launch-film.mp4` 为文件名上传覆盖当前最新 Release 的同名附件（`gh release upload <标签> <文件> --clobber`），并同步 README 中英文的内嵌视频链接。