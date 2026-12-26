#!/usr/bin/env node
/**
 * 中文界面文案的标点检查。
 *
 * 规则：中文界面提示一句话说完不加句号；下一步接在同一句里，不另起「。请」。
 * 只有真正的多句说明才保留句末标点。
 * 这里按源码里的字符串、模板串和 JSX 文本检查，模板串只统计字面量部分，不展开插值。
 *
 * 另外拦一组已知的翻译腔说法，避免改回去。
 */
import { readdirSync, readFileSync, statSync } from 'node:fs'
import path from 'node:path'
import ts from 'typescript'

const root = path.resolve(import.meta.dirname, '..')
// 界面文案出现的范围：网页全部源码、API 文案，以及会在界面里显示的引擎提示。
// src/channels 是 MCP 工具说明，src/llm 是写给模型的提示词，都不按界面文案管。
const scanRoots = [
  'web/src',
  'src/locale',
  'src/core',
  'src/llm/status.ts',
  'src/llm/errors.ts',
  'src/llm/runtime.ts',
  'src/llm/schemes.ts',
  'src/server/mcpCompanion.ts',
]
const skipDirs = new Set(['node_modules', 'dist', 'tests', 'test-results'])
const sentenceEnders = '。！？'
const cjk = /\p{Script=Han}/u

/** 已经统一掉的翻译腔，出现即视为回退。 */
const BANNED_PHRASES = [
  '没有这篇稿件',
  '没有这个阶段的稿件',
  '没有处于',
  '点击一条',
  '请选择一部',
  '当前没有起草、审校或发布中的稿件',
  '这篇稿件没有删掉',
  '暂时没有取得',
  '请点击',
  '改稿栏',
  '没有加载成功',
  '没有通过验证',
  '没有生成内容',
]

function walk(dir, files = []) {
  if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) return files
  for (const name of readdirSync(dir)) {
    const rel = path.relative(root, path.join(dir, name)).split(path.sep).join('/')
    if (skipDirs.has(rel)) continue
    const full = path.join(dir, name)
    const stat = statSync(full)
    if (stat.isDirectory()) walk(full, files)
    else if (/\.tsx?$/.test(name)) files.push(full)
  }
  return files
}

function literalText(node) {
  if (ts.isJsxText(node)) return node.text
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text
  if (ts.isTemplateExpression(node)) {
    return node.head.text + node.templateSpans.map((span) => span.literal.text).join('')
  }
  return null
}

/** 写给模型的提示词常量不按界面文案管，例如 CONTINUE_INSTRUCTION。 */
function isPromptConstant(node) {
  const parent = node.parent
  return (
    parent != null &&
    ts.isVariableDeclaration(parent) &&
    ts.isIdentifier(parent.name) &&
    /(INSTRUCTION|PROMPT)$/.test(parent.name.text)
  )
}

const problems = []

for (const target of scanRoots) {
  const full = path.join(root, target)
  const files = statSync(full, { throwIfNoEntry: false })?.isDirectory() ? walk(full) : [full]
  for (const file of files) {
    const rel = path.relative(root, file).split(path.sep).join('/')
    const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true)
    const visit = (node) => {
      const text = isPromptConstant(node) ? null : literalText(node)
      if (text != null && cjk.test(text)) {
        const trimmed = text.trim()
        const enders = [...trimmed].filter((char) => sentenceEnders.includes(char)).length
        const { line, character } = source.getLineAndCharacterOfPosition(node.getStart(source))
        if (trimmed.endsWith('。') && enders < 2) {
          problems.push({
            file: rel,
            line: line + 1,
            column: character + 1,
            rule: '一句话的界面提示不加句号',
            snippet: trimmed.slice(0, 60),
          })
        }
        if (trimmed.includes('。请')) {
          problems.push({
            file: rel,
            line: line + 1,
            column: character + 1,
            rule: '下一步接在同一句里，不用句号另起',
            snippet: trimmed.slice(0, 60),
          })
        }
        for (const phrase of BANNED_PHRASES) {
          if (trimmed.includes(phrase)) {
            problems.push({
              file: rel,
              line: line + 1,
              column: character + 1,
              rule: `翻译腔：${phrase}`,
              snippet: trimmed.slice(0, 60),
            })
          }
        }
      }
      ts.forEachChild(node, visit)
    }
    visit(source)
  }
}

if (problems.length > 0) {
  console.error(`中文文案检查未通过，共 ${problems.length} 处：`)
  for (const item of problems) {
    console.error(`${item.file}:${item.line}:${item.column}  ${item.rule}\n  ${item.snippet}`)
  }
  console.error('\n规则见 CONTRIBUTING.md 的「界面中文文案」：单句提示不加句号，多句说明保留标点。')
  process.exit(1)
}

console.log('中文文案检查通过：单句提示没有多余句号，也没有已知翻译腔。')
