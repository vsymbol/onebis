#!/usr/bin/env node
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const root = path.resolve(import.meta.dirname, '..')

export function releaseVersion(tag, versions) {
  const match = /^v(\d+\.\d+\.\d+)$/.exec(tag ?? '')
  if (!match) throw new Error(`发布标签必须采用 vX.Y.Z 形式，实际为 ${tag || '(空)'}`)
  const expected = match[1]
  for (const [name, actual] of Object.entries(versions)) {
    if (actual !== expected) {
      throw new Error(`${name} 版本为 ${actual || '(空)'}，与标签 ${tag} 对应的 ${expected} 不一致`)
    }
  }
  return expected
}

function readJson(file) {
  return JSON.parse(readFileSync(path.join(root, file), 'utf8'))
}

export function checkReleaseVersion(tag) {
  const pkg = readJson('package.json')
  const lock = readJson('package-lock.json')
  const plugin = readJson('plugin.json')
  const claude = readJson('.claude-plugin/plugin.json')
  return releaseVersion(tag, {
    'package.json': pkg.version,
    'package-lock.json': lock.packages?.['']?.version,
    'plugin.json': plugin.version,
    '.claude-plugin/plugin.json': claude.version,
  })
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const version = checkReleaseVersion(process.argv[2] ?? process.env.GITHUB_REF_NAME)
    console.log(`发布版本核对通过：${version}`)
  } catch (error) {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  }
}
