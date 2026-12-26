# 参与 Onebis 开发

Onebis 的 npm 包名为 `onebis`。开发者可以在本目录安装依赖、运行单元测试并打开本地预览。源码开发时，未配置 `STUDIO_CONTENT_ROOT` 且没有已保存目录，页面会读取包内 `examples/` 示例目录。生产启动器和桌面应用在没有已保存目录时使用 `~/Onebis`，只在该目录为空时复制示例，再把它保存为当前稿件目录。自动化测试会把示例复制到临时目录，并始终通过 `STUDIO_CONTENT_ROOT` 读取。

```bash
npm ci
npm run setup:python
npm test
npm run studio
```

`npm test` 会先执行完整构建，再运行单元测试与网页功能/集成测试。生产服务和 MCP 伴随进程的测试会启动真实入口，因此干净检出后也能直接运行，不依赖上一次留下的 `dist/`。

在独立的 Onebis 仓库中，`npm run verify` 会依次检查类型、ESLint、内容路径、中文标点、单元与功能/集成测试、模块边界、未使用代码和依赖漏洞。`npm run check:package` 会重新构建、生成 tarball，把它安装到临时目录，并通过真实 MCP HTTP 与 stdio 连接检查工具列表。这两条命令都不读取你的正式稿件或模型密钥。

图像接缝检查（`tests/core/figureSeams.test.ts`）与桌面图标脚本共用仓库根目录的 `.venv`，依赖版本固定在 `requirements-dev.txt`（Pillow 11.3）。`npm run setup:python` 会创建虚拟环境并安装依赖，已就绪时直接跳过；`npm test` 的 `pretest` 和 `ci` 工作流执行的是同一条命令。测试与 `icons:desktop`、`check:icons:desktop` 优先使用 `.venv` 里的解释器，也可以用环境变量 `ONEBIS_PYTHON` 指定已有的 Python 3.9+。

验证新手 MCP 全流程时，运行 `npm run verify:onboarding`。该命令会创建临时空稿件目录，启动随机端口的本机服务，通过真实 MCP 协议完成新建、保存、审校、导出和发布记录登记，再读取 Desk API 核对同一篇稿件；结束后清理进程和临时目录，不读写正式稿件。

首次运行浏览器用例前，执行 `npx playwright install chromium` 安装浏览器。测试服务会先构建网页和 MCP 服务，再用 `bin/onebis-studio.mjs` 启动真实生产入口，不需要在每次运行前手动执行 `npm run build`。网页使用 `e2e` 构建模式，只额外保留内部 `/__ui` 组件页；其余代码与正式发布包一样经过生产构建。Playwright 会为网页和 MCP 分别申请空闲回环端口，测试请求统一从 `baseURL` 派生，不要求固定的 `8802`、`8803` 端口空闲。

## 测试分层

- 核心规则、服务端接口和真实进程测试放在 `tests/`（`tests/web` 之外），由 Vitest 的 Node 项目运行。
- `tests/web/**/*.test.{ts,tsx}` 是网页功能与集成测试：使用 Vitest + happy-dom + React Testing Library + MSW + user-event，渲染真实组件和 provider，只通过 MSW 模拟 HTTP 边界，不替换业务模块。稳定且排查成本高的页面流程优先下沉到这里，不要继续堆到 Playwright e2e。
- `tests/e2e` 只保留跨浏览器/视觉、真实服务进程联动和输入性能这类必须走真实浏览器的链路。Codecov 只汇总 Vitest 覆盖率，不合并 Playwright e2e 覆盖率。
- 共享测试设施在 `tests/web/setup.ts` 与 `tests/web/helpers/`：setup 统一 cleanup、重置 MSW handlers、恢复中文 locale 并清理 localStorage，测试文件不要再重复注册 `cleanup()` 或重置 locale。页面统一用 `renderWithProviders` 渲染，接口用 `server.use(...)` 补充 handler，SSE 用 `helpers/sse.ts`。

开发服务器默认监听回环地址 `127.0.0.1`，端口为 `8800`。如果需要更换端口，可以把端口号作为参数传给启动脚本；启动后会用默认浏览器打开带 `#access_token=…` 的完整地址，`--no-open` 只打印不打开。页面用该片段兑换 HttpOnly、`SameSite=Strict` 的一年期 Cookie，随后清除片段。Desk 令牌优先取 `ONEBIS_DESK_TOKEN`，未设置时由当前用户配置目录下的 `tokens.json`（macOS/Linux 目录 `0700`、文件 `0600`，Windows 依赖用户配置目录的 NTFS 权限）提供，首次启动生成后复用。不要在源码中增加跳过认证的开关，也不要把令牌写入 `localStorage`、日志或稿件目录。

## 验证门禁与输入性能标准

`Typing performance` 使用 Core Web Vitals 的 Interaction to Next Paint（INP）衡量长文连续输入：`tests/e2e/typing-perf.spec.ts` 通过 Event Timing 按 `interactionId` 聚合每次键盘交互的最大耗时，取 p98；顶部和中段两个场景各采样 3 次，要求中位数不超过 200ms，即 INP “良好”标准。Long Animation Frames 只记录阻塞时长、强制样式布局和脚本归因用于诊断，不参与判定。Event Timing 的 `durationThreshold` 为 16ms，低于阈值的极快交互不会上报，因此连续键入次数由 `keydown` 计数校验，Event Timing 只要求确有交互记录并用于计算 p98。该作业在 `xcode-27`（macOS 27.0.1 arm64）运行器上执行，与完整浏览器用例分开统计。

输入路径不得用提高阈值、跳过或移动检查、延迟或省略预览与选区更新来换取通过。正文预览在每次输入后立即同步，渲染结果按块缓存并按块键控更新 DOM，未修改的块保留原节点；`MarkedField` 以 `defaultValue` 仅完成首帧挂载，但在拒收、归一化、撤销、外部替换和输入法组合结束后都必须在绘制前恢复受控值语义。预览正文对屏外块使用 `content-visibility: auto` 跳过渲染；程序化对齐时临时按真实高度排版，对齐结束后恢复跳过渲染，避免估算高度让滚动目标偏移，也不牺牲连续输入时的屏外块优化。保存响应只在草稿仍与发送时一致时才按请求锚点定位，过期响应不会把预览滚回旧位置。修改输入、预览或字段组件后，运行 `node scripts/run-e2e.mjs tests/e2e/typing-perf.spec.ts` 与 `tests/e2e/body-edit.spec.ts` 验证。视觉截图基线 `tests/e2e/visual.spec.ts-snapshots/*-chromium-darwin.png` 以本机 macOS 27.0.1 arm64（`xcode-27`）为准生成，重录基线应在同版本系统上执行。界面、预览、等宽代码与示例 SVG 的中文字体栈统一优先使用系统自带的 Hiragino Sans GB，再回退 PingFang SC；等宽字体栈的拉丁字符保持 Menlo。托管运行器与已安装旧版可下载苹方资产的本机在 PingFang 字宽上不一致，Hiragino Sans GB 在两处渲染逐字节一致。界面与预览的弯引号（U+2018、U+2019、U+201C、U+201D）按 HTML 的 lang 标记选字体：中文界面由只覆盖这四个码位的 Onebis CJK Punctuation 别名交给 Hiragino Sans GB 排成全角，英文界面保留 system-ui 等西文字体优先；不要把中文字体名直接挪到西文系统字体之前，那会连西文字母一起换掉。字体栈令牌统一在 `web/src/styles/theme.css` 的 `@theme` 中维护，`base.css` 的 `[lang|="zh"]` / `[lang|="en"]` 只引用 `--font-sans-zh`、`--font-serif-zh` 与 `--font-latin-*` 令牌，其他样式和正文模板不复制字体列表。

## 行为准则与贡献许可

参与 Issues、Pull Request 和其他协作前，请阅读并遵守[行为准则](CODE_OF_CONDUCT.md)。项目代码按 [Apache-2.0](LICENSE) 发布；除非提交时明确说明另有许可，你提交到本仓库的内容按 Apache-2.0 授权。请只提交你有权贡献的内容；如果提交包含第三方素材，请写明来源和许可，并按 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 的现有做法补充署名。

## 生产启动与桌面安装包

`npm run build` 先把网页构建到 `dist/web`，再编译 MCP 与本地 API。`npm start` 运行生产模式，默认使用随机可用端口并关闭自动打开浏览器；`node bin/onebis-studio.mjs --port 8800` 可以指定页面端口。`npx onebis` 使用同一个启动器；未指定稿件目录且没有已保存设置时，按前述规则初始化 `~/Onebis`。

桌面应用使用 Electron，主进程在 `electron/main.mjs`，通过 `ELECTRON_RUN_AS_NODE` 启动同一个本地服务。打包命令：

```bash
npm run dist:mac -- --arm64
npm run dist:win
npm run dist:linux
```

产物写入 `release/`。electron-builder 要求固定 Electron 版本；升级时同步修改 `package.json` 与 `electron-builder.yml`。业务代码和普通依赖留在 `app.asar` 中，不把 `dist`、`bin` 或整份 `node_modules` 解包。示例目录需要复制到用户稿件目录，因此和 `@napi-rs/keyring` 等原生模块一起保留在 `app.asar.unpacked` 中；原生模块必须按 Electron ABI 重建。文件锁使用纯 JavaScript 的 `proper-lockfile`，不要为了这一项引入需要按 Electron ABI 分别编译的原生模块。Electron 的 Node 子进程直接运行 ASAR 内的启动器，不把 `app.asar` 当作普通工作目录。

桌面产物的真实写入验收使用 `npm run smoke:desktop -- <可执行文件路径>`。脚本会先把完整应用复制到隔离临时目录，避免偶然读到源码仓库的 `node_modules`，再创建临时用户目录和稿件目录，检查本地访问认证、页面会话、HTTP 与 stdio MCP、稿件保存、旧修订号冲突和正常退出。测试所需的 Desk 与 MCP 令牌都由环境变量显式提供，不读取真实令牌文件或钥匙串。Linux 无显示器的运行环境通过 `xvfb-run` 执行。GitHub Release 工作流在 macOS Intel、macOS Apple Silicon、Windows x64 和 Linux x64 的对应运行器上分别构建并运行这项验收；只确认安装包存在不算通过。

macOS 签名与公证使用维护者的 Developer ID 证书和 App Store Connect Team API Key（electron-builder 的 `mac.notarize` 设为 `true`）。发布工作流从仓库级 Secrets 读取 `CSC_LINK`、`CSC_KEY_PASSWORD`、`APPLE_API_KEY_P8`、`APPLE_API_KEY_ID` 和 `APPLE_API_ISSUER`，只在 macOS 构建作业把 `.p8` 写入临时文件，构建结束后删除；构建后由工作流校验 Developer ID Application 签名和 `stapler` 票据，再运行桌面冒烟。Windows 代码签名需要相应证书，目前未配置。本地缺少 Developer ID 证书时产物未签名；如果钥匙串已有 Developer ID 证书但没有提供 API Key，electron-builder 会完成签名并只提示跳过公证，因此本地产物也必须执行 `codesign --verify --deep --strict --verbose=2 <路径>/Onebis.app` 和 `xcrun stapler validate <路径>/Onebis.app`，通过后才能写成“已签名”或“已公证”。Windows 和 Linux 安装包应分别在对应系统或 GitHub Actions 上构建并做启动验证；macOS 上的交叉编译结果不能代替这些验证。

### 桌面图标

`web/public/app-icon.png` 是网页图标和所有桌面图标的唯一原图。网页继续使用透明背景；桌面生成脚本为三端分别合成白色圆角底板，不修改这张原图。替换原图后运行：

```bash
npm run icons:desktop
npm run check:icons:desktop
```

生成结果包括 Windows 的多尺寸 `electron/app-icon.ico`、Linux 的 512 像素 `electron/app-icon-linux.png`、传统 macOS 的 `electron/app-icon.icns`，以及 Icon Composer 的前景图 `build/icons/macos/Icon.icon/Assets/book.png`。`icon.json` 是 macOS 材质和外观配置的源文件，不通过脚本重写。不要把同一张图再复制成 `electron/app-icon.png` 或第二套平台资源；Electron 运行时和 electron-builder 都直接引用上述文件，Linux 的 hicolor 各尺寸由构建器从 512 像素 PNG 生成。

生成脚本使用 Python 3 和 Pillow，版本要求与图像接缝检查相同。ICNS 只在 macOS 上通过 `iconutil` 更新；在其他系统运行生成命令会保留已有 ICNS。编译 `Icon.icon` 需要 Xcode 26 及以上，因此 macOS 发布作业使用 `macos-26-intel` 和 Apple Silicon 的 `macos-26` 运行器。`tests/server/pluginLayout.test.ts` 会执行一致性检查，并核对 ICO 尺寸、ICNS 类型、Linux PNG 尺寸和打包引用；只替换某一份生成图而没有更新源图或其他平台产物时，测试会失败。

Onebis 是本地桌面写作工具。开发模式由 Vite 提供前端和 API，生产模式由 `src/server/productionDesk.ts` 提供构建后的静态文件和同一套 `studioMiddleware`。两者都只监听本机回环地址，不引入多用户托管架构。

## 产品边界与进度

README 的平台表和“首次公开版本状态”说明当前能力与发布状态。写文档和提 PR 时保留这些边界，不要把计划中的能力写成已有能力，也不要把尚未在对应系统启动验证的安装包写成已验证。

平台登录、直接发布和排期在计划中。多人协作要先有服务端部署形态，包括账号体系、权限和并发编辑；把监听地址改成 `0.0.0.0` 不构成多人协作。生图、剪片和埋点不做。

## 文档与品牌

用户文档放在 `docs/`，由 [README.md](README.md) 的文档表索引。品牌、术语与对外文案见 [docs/品牌与传播.md](docs/品牌与传播.md)，界面中文文案的来源与取舍见 [docs/中文文案规范.md](docs/中文文案规范.md)，发布说明模板见 [docs/发布说明模板.md](docs/发布说明模板.md)。这三份文档面向使用者、贡献者和维护者，随公开仓库与 npm 包发布；修改时要与 README 和包内文档保持一致。`docs/` 只放面向使用者、贡献者和维护者的公开文档，每个文件都要在 README 或 CONTRIBUTING 中被引用；公开文档只描述用户可见的行为、使用方式和公开接口与配置格式，不写实现方式、内部标记与参数取值、方案取舍、设计原理、决策过程或未公开规划。内部定位、渠道规范、宣传策略、设计提案、动效审视与决策记录不进入本仓库。

更新前端依赖后，请核对 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) 中浏览器端库的许可清单，确保版本与许可文本仍然对应。

## 稿件保存结构

所有渠道的正文保存都调用 `src/core/itemStore.ts` 的 `saveItemContent`。这个函数依次检查稿件是否存在、修订号和字段修改；测试专用 fixture 稿件的只读状态单独处理，再校验完整结构并写入磁盘，最后更新 `item.json` 与生成内容标记。各渠道只提供自己的 `mutate` 和 `validate`，不复制修订检查、版本快照或元数据更新流程。

Desk 与独立 MCP 进程在写入同一篇稿件前，还会通过 `src/core/fileLock.ts` 获取内容根内的跨进程锁。锁目录位于 `.onebis/locks/`，由 `proper-lockfile` 以原子创建目录的方式独占获取，并在持有期间自动更新修改时间。进程内的同一键等待由队列串行化，跨进程等待上限为 10 秒；持有进程崩溃后，超过 5 秒没有续期的锁会被后续请求回收。锁覆盖修订号检查、正文写入、`item.json` 和生成标记更新；阶段切换与附件写入使用同一把锁。新建稿件使用渠道级锁，并由 `reserveNextItemDir` 独占创建编号目录。`writeFileAtomic` 负责同目录临时文件和原子替换，`writeAllowedJson` 与版本快照都复用它。不要在平台适配器里另写锁、直接覆盖 JSON 或重新实现编号分配。外部编辑器不参与这套锁，仍可直接修改稿件；读取时以 `content.json` 的实际内容计算修订号。网络文件系统不一定支持锁目录原子创建和修改时间语义，稿件目录应使用本机磁盘。

`readItemMeta` 发现稿件目录中的 `content.json` 后，会解析正文并排除顶层 `ship` 发布记录，再对规范化内容计算修订号。外部编辑器只修改正文、没有同步更新 `item.json` 时，详情读取、409 返回和文件监听仍使用新版本，不会把旧修订号当成最新状态；只修改 `ship` 链接或数据不会产生正文修订。

公众号、小红书、公众号贴图、X、知乎、少数派、V2EX、掘金、小众软件、即刻、抖音和微信视频号共用这条保存链路，不按平台另写实时保存实现。`web/src/lib/events.tsx` 的全局 SSE 连接负责把当前稿件查询标记为失效。编辑页取得新详情后，将详情交给保存队列：没有本地修改时直接载入，有本地修改时走同一个 `onRemote` 合并入口。列表、发布条件和操作记录也会随事件刷新。

网页编辑器共用 `web/src/editor/useManuscriptSave.ts`，负责自动保存计时、⌘S、串行队列、最新修订号、保存状态、失败重试和冲突暂停，也是接收远端详情的唯一协调入口。

`receiveRemote` 统一处理重复修订号、等待当前请求、保存期间重新获取新版本和自动重新合并次数。渠道组件的 `onRemote` 只比较字段或内容块并更新输入，不自行排队、重新获取详情或修改修订号。`buildCurrent` 在真正发送请求前收集当前草稿；渠道组件只声明自己的字段补丁和保存成功后的基线。

发布记录通过 `saveAfterDraft` 排在草稿之后，阶段切换通过 `saveAndStage` 排在当前草稿之后，两者都使用队列中的最新修订号。网络失败的操作会保留在“重试”入口，后续正文仍可保存。带修订号的 409 会暂停队列；自动合并未能解决冲突时保持暂停，用户载入远端内容或保留当前编辑后再解除。

阶段或发布记录自身遇到 409 时，解除冲突后的首次重试会先保存当前正文，再执行原操作；补存正文失败也不会跳过原操作。

`tests/web/manuscriptMerge.test.ts` 覆盖字段和内容块的三路比较及基线推进。`tests/web/manuscriptSaveQueue.test.ts` 覆盖请求期间的新编辑、409 重试、阶段失败重试和载入远端后取消旧操作。浏览器中公众号、小红书和抖音的冲突恢复、SSE 断线补拉和阶段顺序由 `tests/e2e/writingExperience.spec.ts` 验证。

同一个浏览器测试文件还逐一覆盖十六个稿件渠道的外部标题自动载入，以及本地正文待保存时合并外部标题。新增渠道必须加入这两组场景，不能只验证公众号。`tests/server/revision.test.ts` 和浏览器文件监听用例共同覆盖外部编辑器只修改 `content.json` 的情况。

`web/src/editor/manuscriptMerge.ts` 提供字段和正文块的三路比较。`serverBase`（块稿为 `serverBaseRef`）保存最近一次确认的远端完整快照，是比较双方修改的共同基线；`adopted`、`savedShotRef` 和 `savedRef` 表示当前界面中已经保存的内容，用来生成补丁。

这两类数据不能混用。自动合并后，本地仍未保存的字段必须保留在旧的已保存基线中，否则队列会误以为这些字段无需提交。保存成功、载入远端和明确保留当前内容后，都要更新相应基线。

内容块没有持久化 ID，只有结构稳定时才能按索引合并不同块。本地结构操作还需要单独标记，直到包含该结构的正文写入成功。撤销、重做和历史版本恢复后，根据恢复的内容块快照与已保存基线重新计算这个标记。`sourceUrl` 在编辑器内部统一用空字符串表示缺失；`meta` 是否存在取决于渠道，不能给没有发布设置的渠道凭空构造一份空元数据。

阶段接口仍更新 `item.json`，不经过正文补丁。没有返回当前修订号的 409 表示阶段流转不合法，按普通操作错误显示；只有带当前修订号的 409 才打开外部修改差异。冲突后选择“保留我的内容”，下一次正文写入会提交完整内容快照；块稿在普通编辑时仍可使用单块 `blockEdit`。

## 新增稿件平台

保存、修订号、SSE 失效、三路合并、冲突恢复、阶段切换和发布记录重试都是共用能力。新平台不要复制 `useManuscriptSave`、`manuscriptMerge`、事件订阅或服务端修订检查。接入时按下面的顺序登记：

1. 在 `src/core/ship.ts` 增加产线与发布出口，并补齐 `SHIP_FIELDS`。在 `src/core/manuscript.ts` 把产线放入长文、动态、图文或视频分组。
2. 普通图文或短帖加入 `src/core/outboxRoutes.ts` 的 `OUTBOX_LINES`，确定 `outboxRoute`；视频稿加入 `src/core/kindBase.ts` 的 `VIDEO_LINES`。适配器注册表、服务端列表与新建接口、网页路由和浏览器同步矩阵会从这些名单生成。稿件目录统一为 `<内容根>/<渠道>/items`，由 `channelItemsDir` 和 `outboxDirectory` 推导。`src/core/save.ts` 的写入白名单也遍历 `LINE_OUTLETS`，不需要为新产线重复添加目录。公众号保留 `/api/articles` 与独立文章页外壳，接口路径统一由 `manuscriptApiOfLine` 提供。
3. 补齐 `PLATFORM_CONTENT`、`OUTBOX_CONTENT_TYPE`（图文）、`TEMPLATE_FILES`、栏目文案、平台字段、预览场景，以及账号资料、标准文档和素材等非稿件目录。前三项使用完整的 `StudioLine` 或 `OutboxLine` 类型，漏登记会在类型检查时报错。`LINE_HINT` 与侧栏图标等展示声明也需要同步补齐。
4. 根据内容形态选择现有的 `ItemDoc`、`BlockItemDoc` 或 `FilmDoc`。如果新平台只是字段不同，应扩展共享的 `PlainShot`、`FilmShot` 和字段声明，不要复制一套保存队列。只有正文结构确实不同，才增加新的编辑器适配器，并把它接到 `useDocEditor` 或同一个 `useManuscriptSave`。
5. 为新平台补充内容解析与校验、字段补丁、导出文本、预览和媒体规则。`readItemMeta` 统一按 `content.json` 计算修订号；外部编辑器只修改正文时，也必须能识别新版本。

验收时运行 `tests/server/createManuscript.test.ts` 的全产线注册检查，以及 `tests/e2e/writingExperience.spec.ts` 的全渠道矩阵。矩阵会自动包含新产线，逐一验证外部修改自动载入、本地正文与外部标题合并；新平台还应补充自己的字段、预览、媒体和导出测试。完整 `npm test`、`npm run typecheck` 和相关浏览器用例通过后，才算接入完成。

## 写操作安全策略

`PATCH`、`POST`、`PUT`、`DELETE` 等接口会修改内容，服务端会严格校验浏览器的 `Origin` 请求头。请求来源的协议必须是 `http`，主机名必须是 `127.0.0.1` 或 `localhost`，端口必须与当前 Desk 服务一致。请求没有携带 `Origin` 请求头、来源是外部站点，或者来自其他本机端口时，接口会直接返回 `403 Forbidden origin`，拒绝这次请求。Desk 的 `/api/*`、`/media/*` 和其他稿件素材路由同时要求有效凭据：脚本使用 `Authorization: Bearer <ONEBIS_DESK_TOKEN>`，浏览器使用一年期 HttpOnly Cookie。用自定义脚本调用写接口时，还要带上与当前界面完全一致的 `Origin` 请求头。`GET` 与 `POST /api/auth/session` 分别用于检查会话和用 Bearer 兑换 Cookie；其他方法返回 405。静态页面和哈希前端资源可以公开返回，但其中不含稿件内容。开发服务器还禁止通过 Vite 的 `/@fs`、`/@id` 直接读取稿件目录，新增调试路由时不要绕过 `studioMiddleware`。Desk 的 JSON 请求体上限为 8 MiB，超过上限返回 413；图片和视频继续使用各自的上传大小限制。MCP 与 Desk 令牌是两套独立边界，不要混用。MCP 始终校验 Bearer：`mcpAuth.ts` 在设置非空的 `ONEBIS_MCP_TOKEN` 时使用环境变量，否则从当前用户配置目录 `tokens.json` 的 `mcp` 字段读取首次生成的随机值。`mcpConfig.ts` 为 HTTP 客户端生成授权头，stdio 桥接只读取令牌文件中已经保存的令牌，不自行生成。Desk 启动伴生子进程前先解析令牌，并只通过子进程环境传递同一个值；不要写回父进程，否则默认 stdio 配置会误以为用户显式设置了环境变量。`mcpCompanionToken.test.ts` 覆盖首次生成时的传递，其他测试通过 `tests/contentRoot.ts` 设置隔离的 MCP 令牌，不接触真实令牌文件。

单元测试在 `tests/contentRoot.ts` 中设置固定 Desk 令牌，`tests/deskFetch.ts` 只为本机数据请求补 Bearer；验证 401 时必须使用 `fetchWithoutDeskAuth`。Playwright 通过 `tests/e2e/deskAuth.ts` 设置同源 Cookie，新建浏览器上下文也要使用这份状态；直接运行在 Node 中的接口请求使用 `deskFetch`。这些辅助函数只属于测试，不得进入产品代码。`tests/server/deskAuth.test.ts` 覆盖无凭据、错误令牌、Cookie、令牌持久化、启动自动打开、Host/Origin 和 Vite 文件读取边界。

## 本机模型与外部接口

本机大语言模型的硬件环境要求与权重准备步骤详见 [docs/本机模型.md](docs/本机模型.md)。DeepSeek、智谱 GLM、OpenRouter 与本地 Ollama 的参数配置详见 [docs/外部接口.md](docs/外部接口.md)。

## 首次公开与版本发布

Onebis 的源码仓库是 [vsymbol/onebis](https://github.com/vsymbol/onebis)。`v0.1.0` 已通过 GitHub 托管 CI、真实 OIDC、npm 发布和 GitHub Release 完成首次公开发布；`v0.1.1` 通过同一流程发布，macOS Apple Silicon 与 Intel 安装包已完成 Developer ID 签名和 Apple 公证，Windows、Linux 安装包保持未签名并在对应系统运行器上完成构建与启动验证。后续版本仍按下面步骤核对版本、创建标签并推送，发布结果以实际工作流记录为准。

### 发布物的边界

源码仓库和 npm 包都提供完整工作台：`npm run studio` 用于源码开发，`npx onebis` 启动构建后的网页、本地 API 和 MCP。npm 包另外提供 `onebis-mcp-server` 与 `onebis-mcp-stdio`，并包含 MCP 工具、示例内容、插件清单和网页静态产物。Electron 安装包不通过 npm 分发；各平台的验证范围以发布说明为准。

### 首次发布

首次发布前，在仓库根目录依次执行：

```bash
npm ci
npm run verify
npm run verify:onboarding
npm run check:package
```

首次运行浏览器测试时执行 `npx playwright install chromium`，再执行 `npm run test:e2e`。

确认默认分支是 `main`，Actions 允许读取仓库内容和运行工作流。工作流引用版本标签，由 `.github/workflows/actions.lock` 固定到完整提交 SHA；修改工作流后运行 `gh actions-lock` 更新锁文件，再运行 `gh actions-lock --verify` 检查锁文件与工作流一致。

推送 `main` 后，确认 `ci` 的 verify、Browser e2e 与 Typing performance 三项任务都在 GitHub 托管运行器上通过。本地通过不能替代这一步。

### 创建 npm 包并配置可信发布

npm 目前要求 trusted publisher 关联的包已经存在。第一次配置前，由有写权限的维护者按下面的步骤发布一个只用于占名的 `0.0.0` 版本，或者先在 npm 网站建立占位包。不要在 GitHub Secrets 中保存长期 npm token。不要人工发布正式的 `0.1.0`：正式版本只由后面的标签工作流发布，避免标签执行时同一版本已经存在。

使用 `0.0.0` 占名包时，先确认当前源码已经通过 `npm run check:package`，再执行以下命令。`mktemp -d` 每次建立全新的临时目录；这里只改变临时包的版本号，不修改正式 `0.1.0` 的四份版本清单，也不创建 `v0.0.0` 标签或 GitHub Release：

```bash
npm view onebis version
reserve_dir="$(mktemp -d)"
npm pack --ignore-scripts --pack-destination "$reserve_dir"
tar -xzf "$reserve_dir"/onebis-0.1.0.tgz -C "$reserve_dir"
cd "$reserve_dir/package"
npm version 0.0.0 --no-git-tag-version
npm publish --ignore-scripts --access public
```

临时包没有安装开发依赖，所以最后一条命令用 `--ignore-scripts` 跳过再次构建；发布内容来自刚刚已经通过 `check:package` 的 tarball。不要把这个参数用于正式版本的标签发布。

第一条命令如果已经返回版本，说明包名或包体已经存在。此时停止占名操作，先核实 `onebis` 的所有者和已有版本，不要继续发布。如果返回 `E404`，说明当前 registry 中找不到这个包，可以继续占名；遇到网络、认证或权限错误时先排查，不要把这类错误当成包不存在。占名包发布成功后，进入 npm 包设置的 **Trusted Publisher**，选择 GitHub Actions，并填写：

- Organization or user：`vsymbol`
- Repository：`onebis`
- Workflow filename：`release.yml`，只填文件名，不填 `.github/workflows/` 路径
- Environment：`npm`
- Allowed actions：允许 `npm publish`；如果只允许 staged publish，当前工作流的直接发布会被拒绝

在 GitHub 仓库建立名为 `npm` 的 Environment，并按维护要求配置审批人和分支限制。公开仓库的 Release 需要 `contents: write`，OIDC 发布需要 `id-token: write`；这些权限只授予 `release.yml` 的发布作业。

### 发布版本

`package.json`、`package-lock.json`、`plugin.json` 和 `.claude-plugin/plugin.json` 使用同一个版本。当前发布入口只接受 `vX.Y.Z` 形式的稳定标签，预发布版本需要另设 dist-tag 流程，不能直接使用这里的 `latest` 发布步骤。发布前更新这些版本并提交。

本地需要复检要发布的提交时，用 `git worktree add ../onebis-v0.1.0 <提交>` 单独检出这次提交再跑检查；工作区里还有未提交改动时，不要用它的结果判断能否发布。检出和推送完成后，在独立仓库执行：

```bash
npm run check:release-version -- v0.1.0
git tag -a v0.1.0 -m "Onebis 0.1.0"
git push origin main v0.1.0
```

标签推送后，`release.yml` 会先运行完整质量门、真实 MCP 流程、打包安装检查和 macOS 浏览器测试。桌面矩阵随后在对应系统上构建并真实启动应用、保存稿件；macOS 两个架构使用 Developer ID 签名并提交 Apple 公证，Windows 和 Linux 安装包保持未签名。全部成功后，发布作业通过 npm OIDC 与 provenance 发布同一个 tarball，再把安装包、macOS ZIP、npm tarball 和 `SHA256SUMS` 附加到 GitHub Release。不要在测试仍在运行时手动补发 npm 版本。

需要核对已有标签时，可以在 GitHub Actions 中手动运行 `release.yml` 并输入标签。手动入口只检查版本，不会发布。

GitHub Release 的说明由 `--generate-notes` 根据提交生成，工作流不读取手写稿。要写更完整的对外说明时，按 [docs/发布说明模板.md](docs/发布说明模板.md) 替换版本号、实际变更和验证范围，再把内容贴到 Release 页面；模板里标着“仅在实际构建并验证后列出”的平台，没有构建就不要写。

每次发布完成后，同步更新 README 的中英文状态说明和本节开头的发布记录；这些描述过期后比没有更难核对。

### 失败处理

- **版本不一致**：让四个清单的版本与标签一致，删除本地错误标签后重新创建；已经推送的错误标签应按仓库保护规则处理，不要复用已经发布到 npm 的版本号。
- **OIDC 拒绝发布**：核对 npm 包名、仓库所有者、仓库名、`release.yml` 文件名、`npm` Environment 和 `npm publish` 权限。首次配置前还必须确认包已经存在。npm 返回 404 时，还要确认 Trusted Publisher 已保存，并且没有超过首次发布的 2 天有效期；必要时查看发布日志中的 OIDC 兑换错误。
- **测试失败**：在对应提交上修复并重新运行 `ci`。不要通过跳过 e2e、降低审计级别或删除版本检查来让发布作业变绿。
- **macOS 签名或公证失败**：确认五个签名与公证 Secrets 已配置、`CSC_LINK` 对应 Developer ID Application 证书且与 API Key 属于同一团队、API Key 未被吊销、证书未过期，并查看公证日志；不要通过跳过 Developer ID 身份或 `stapler` 票据校验，也不要把 `notarize` 改回 `false` 来绕过失败。
- **GitHub Release 失败但 npm 已发布**：保留已经发布的 npm 版本，单独补建同一版本的 GitHub Release；不要用同一版本号重新发布 npm 包。
