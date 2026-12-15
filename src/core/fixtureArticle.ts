/**
 * 预览夹具：把各类正文块各放一份，只用来验证排版能跑通。
 * 内联在代码里，避免运行时从包外读文件。
 */
export const FIXTURE_ARTICLE_JSON = `{
  "id": "fixture",
  "title": "这是夹具，不作参考",
  "status": "draft",
  "publishedAt": "",
  "reference": false,
  "cover": {
    "art": "cover.png"
  },
  "blocks": [
    {
      "type": "paragraph",
      "text": "夹具开场，不作参考。"
    },
    {
      "type": "paragraph",
      "text": "这是夹具，不作参考",
      "theme": "黄砖",
      "cost": "只用来把预览跑通。"
    },
    {
      "type": "section",
      "no": "01",
      "title": "夹具章节"
    },
    {
      "type": "term",
      "name": "夹具",
      "text": "只用来占位。"
    },
    {
      "type": "heading",
      "text": "夹具块不是文风样本"
    },
    {
      "type": "paragraph",
      "text": "正文句子只为占位，不能当论题或写法参考。"
    },
    {
      "type": "compare",
      "rows": [
        {
          "left": "夹具",
          "right": "真源稿"
        }
      ]
    },
    {
      "type": "steps",
      "items": [
        "打开夹具预览",
        "确认各块能渲染",
        "不要抄进第 01 篇"
      ]
    },
    {
      "type": "quote",
      "text": "不作参考。"
    },
    {
      "type": "code",
      "text": "const fixture = true"
    },
    {
      "type": "figure",
      "file": "fixture.png",
      "caption": "夹具图。"
    },
    {
      "type": "divider"
    },
    {
      "type": "paragraph",
      "text": "给本号加星标。"
    }
  ]
}`
