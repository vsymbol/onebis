# 本机模型

本目录使用 MLX 框架，在 Apple Silicon 芯片上运行写稿模型。下文的环境准备、权重下载和服务启动命令只适用于完整源码仓库；npm 包只包含 `model.json` 与 `paths.mjs`，不包含 `ensure.mjs`、`serve.mjs` 和 Python 脚本。页面切换与字段改稿说明见 [稿件台](../docs/稿件台.md)；运行环境与权重准备见 [本机模型](../docs/本机模型.md)。

onebis Desk 可在“本机插件”和“外部接口”之间切换。使用外部接口时，需要配置接口地址与模型名称，并按服务商要求设置 API 密钥。使用本机插件时，本地服务会按需把模型载入内存或从内存释放，并在 `http://127.0.0.1:8801/v1` 提供接口。模型默认不常驻内存，模型权重不进入版本库，由脚本统一下载。

模型选择和外部连接保存在当前系统用户的 onebis 配置目录 `llm.json` 中；外部 API 密钥只保存在系统钥匙串，不写入这个文件。自动化测试的模拟服务位于 `runtime-fake/`，测试配置由 `STUDIO_CONFIG_DIR` 隔离，不会影响本机真实配置。打开改稿栏的浮层后，可以勾选多种写作方案并行生成。

## 钉死的模型

Qwen3.8 官方没有 8B 或 14B 型号。Qwen3.5 的 9B 带有视觉编码器，而写稿不需要图像。本目录固定使用两档官方纯文本 MLX 8bit 模型：默认使用 [`Qwen/Qwen3-8B-MLX-8bit`](https://huggingface.co/Qwen/Qwen3-8B-MLX-8bit)（约 8.45 GB），同时保留 [`Qwen/Qwen3-14B-MLX-8bit`](https://huggingface.co/Qwen/Qwen3-14B-MLX-8bit)（约 15.2 GB）。

页面上可以切换这两档模型；模型已经加载时，切换档位会先从内存释放当前模型。写稿时关闭思维链。完整锁定配置见 [model.json](./model.json)。内存紧张时使用 8B。

## 准备

在 `onebis` 目录中执行：

```bash
npm run llm:ensure
```

脚本会选用 Python 3.10 或更高版本，在本目录创建 `.venv`，安装 `mlx-lm`，并从 `hf-mirror.com` 下载尚未就绪的权重到 `weights/`。默认下载 8B 与 14B 两档，其中一档可用即可写稿。系统自带的 Python 3.9 不能使用。

直连 Hugging Face 常常失败，因此默认使用镜像。如需更换镜像，设置环境变量 `HF_ENDPOINT`。已经下载过的权重需要加上 `--force` 才会重新下载。只下载一档时，加上 `--id qwen3-8b-mlx-8bit`。

## 命令

一次性生成可以使用标准输入或 `--prompt`：

```bash
printf '把这一栏改得更短：……' | npm run llm:generate
npm run llm:generate -- --prompt '写开篇，不超过 120 字。'
```

单独启动本机接口时：

```bash
npm run llm:serve
```

服务地址是 `http://127.0.0.1:8801/v1`，只监听回环地址。页面加载模型和这条命令共用该地址，不要同时启动两个服务。本机服务只提供这个接口，不读取账号，也不读取写作指南。

写稿提示词在源码仓库中位于 `src/llm/writer.md`，构建后的 MCP 服务读取 `dist/llm/writer.md`。页面会在每次请求时填入读者和本刊声音。本模型只修改作者选中的一栏，不写整篇。平台规则保存在 onebis 的内置平台资料中，不在这个目录。
