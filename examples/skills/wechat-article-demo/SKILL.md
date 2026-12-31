---
name: wechat-article-demo
description: 为示例账号「山丘手记」写一篇职场沟通文章：从题目出发，完成定题、成文、定稿三个动作，交付可供作者终审的最终稿。适用于演示公众号写稿、改稿与评审。
paths:
  - wechat/**
compatibility: 随包示例，面向 onebis 的公众号稿件目录。
license: CC0-1.0
metadata:
  version: "1.0.2"
---

# 写稿

这是随包示例技能，用来演示 onebis 如何把写作规范、模板与稿件目录放在一起。

## 写作目标

每篇讲清一个具体的职场沟通场合：读者读完，能拿到一句可以照着说的话。读者正在处理具体问题，不需要泛泛的道理。

## 三个动作

| 动作 | 产物 | 进入前读 | 出口 |
| --- | --- | --- | --- |
| 1 定题与取证 | `notes/brief.md`、`notes/evidence.md` | `references/guide.md` 与 `references/stages.md` 的动作 1 | 每个读者问题都有材料支撑 |
| 2 成文 | `content.json` | `references/guide.md` 与 `references/stages.md` 的动作 2 | 每个读者问题都在某一节得到回答 |
| 3 定稿 | 同一份 `content.json`、`review/review.md` | `references/stages.md` 的动作 3；文字稳定后读 `references/format.md` | 内容检查通过，JSON 可解析 |

## 硬约束

1. 写进正文的关键事实、参数与流程都要有出处；查不到的，删掉或改成读者可以自己核对的说法。
2. 不写真实姓名、公司、客户、联系方式与未公开信息。
3. 示例账号只作示范，不写下载号召，也不把产品名当文章主线。
4. 正文块、配图与封面按 `references/format.md` 制作。
5. 范文只用来学写法，不照搬范文的话题、句子与事实。

## 加载表

- 每个动作开始前：读 [references/guide.md](references/guide.md) 与 [references/stages.md](references/stages.md) 的对应一节。
- 动作 1 选开篇方式：在 onebis 平台资料的「稿件模板」里查看公众号的四套稿件模板，选定后写进稿件的 `template` 字段。
- 动作 3 文字稳定后：读 [references/format.md](references/format.md)。
- 验收口径：在 onebis 平台资料的「平台规则」里查看公众号发布规格与内容红线，并按 `references/format.md` 检查。
- 新建工件：用 `assets/` 下对应的模板。

## 模板

| 新建工件 | 模板 |
| --- | --- |
| `notes/brief.md` | [brief-template.md](assets/brief-template.md) |
| `notes/evidence.md` | [evidence-template.md](assets/evidence-template.md) |
| `notes/outline.md`（按需） | [outline-template.md](assets/outline-template.md) |
| `review/review.md` | [review-template.md](assets/review-template.md) |

## 验证

在 onebis 中打开这篇稿，运行内容检查；没有阻断项后再交给作者终审。
