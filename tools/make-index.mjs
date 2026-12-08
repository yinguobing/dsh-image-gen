#!/usr/bin/env node
/**
 * 生成插件索引（site/index.json）。
 *
 * 为什么用脚本而不是手写：索引里的 `publishTimestamp` 必须是 npm 上的发布时间，
 * `engines.dsh` 必须和 package.json 一字不差，标题描述应该和 locale 一致。
 * 三处都是「两边的值必须相等」的东西——手写迟早会漂。
 *
 *   node tools/make-index.mjs            用 package.json 里的版本，缺就补一条
 *   node tools/make-index.mjs --check    只校验不写盘（CI 用）
 *
 * 已列出的旧版本会保留：用户回退要用它们。
 */
import { readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const INDEX = join(ROOT, 'site', 'index.json')
const ICON = 'icons/dsh-image-gen.svg'
const CHECK = process.argv.includes('--check')

const readJson = async path => JSON.parse(await readFile(path, 'utf8'))

const pkg = await readJson(join(ROOT, 'package.json'))
const en = await readJson(join(ROOT, 'locale', 'en.json'))
const zh = await readJson(join(ROOT, 'locale', 'zh.json'))

/** npm 上的发布时间（Unix 秒）。拿不到就别写盘——宁可失败，也别写个假时间。 */
const publishedAt = async (name, version) => {
  const response = await fetch(`https://registry.npmjs.org/${name.replace('/', '%2F')}`, {
    signal: AbortSignal.timeout(15_000),
    headers: { accept: 'application/json' },
  })
  if (!response.ok) throw new Error(`registry 查不到 ${name}：HTTP ${response.status}`)
  const payload = await response.json()
  const stamp = payload?.time?.[version]
  if (typeof stamp !== 'string') throw new Error(`registry 上还没有 ${name}@${version}`)
  return Math.floor(Date.parse(stamp) / 1000)
}

let index
if (existsSync(INDEX)) {
  index = await readJson(INDEX)
} else {
  index = {
    format: 1,
    title: { en: "yinguobing's DSH plugins", zh: 'yinguobing 的 DSH 插件' },
    description: { en: 'Local-first plugins for DeepSeek Harness.', zh: '给 DeepSeek Harness 的本地优先插件。' },
    plugins: [],
  }
}

index.format = 1
index.plugins ??= []

let plugin = index.plugins.find(entry => entry.name === pkg.name)
if (plugin === undefined) {
  plugin = { name: pkg.name, versions: [] }
  index.plugins.push(plugin)
}

// 标题、描述、图标、仓库：能从仓库里推出来的全部推出来，别造第二份真相
plugin.title = { en: en.meta.title, zh: zh.meta.title }
plugin.description = { en: en.meta.description, zh: zh.meta.description }
plugin.icon = ICON
plugin.author = typeof pkg.author === 'string' ? pkg.author : pkg.author?.name ?? ''
plugin.homepage = `${pkg.repository.url.replace(/^git\+/, '').replace(/\.git$/, '')}#readme`
plugin.repository = { url: pkg.repository.url.replace(/^git\+/, '').replace(/\.git$/, '') }
plugin.versions ??= []

const known = plugin.versions.some(entry => entry.version === pkg.version)
if (!known) {
  if (CHECK) {
    console.error(`${pkg.name}@${pkg.version} 还没写进索引，跑 node tools/make-index.mjs`)
    process.exit(1)
  }
  const stamp = await publishedAt(pkg.name, pkg.version)
  plugin.versions.push({
    version: pkg.version,
    publishTimestamp: stamp,
    source: { type: 'npm' },
    engines: { dsh: pkg.engines.dsh },
  })
  console.log(`+ ${pkg.name}@${pkg.version}（发布于 ${new Date(stamp * 1000).toISOString()}）`)
}

// 每个版本都对齐 package.json 的 engines：两处不一致，安装时的检查就会打架
for (const version of plugin.versions) version.engines = { dsh: pkg.engines.dsh }

// 新的排在前面（读者第一眼要看到最新）
plugin.versions.sort((a, b) => b.publishTimestamp - a.publishTimestamp)

if (!existsSync(join(ROOT, 'site', ICON))) {
  console.error(`图标缺失：site/${ICON}`)
  process.exit(1)
}

const text = `${JSON.stringify(index, null, 2)}\n`
if (CHECK) {
  const current = existsSync(INDEX) ? await readFile(INDEX, 'utf8') : ''
  if (current !== text) {
    console.error('site/index.json 与仓库状态不一致，跑 node tools/make-index.mjs 重新生成')
    process.exit(1)
  }
  console.log('索引已是最新')
} else {
  await writeFile(INDEX, text)
  console.log(`写入 site/index.json（${index.plugins.length} 个插件，${plugin.versions.length} 个版本）`)
}
