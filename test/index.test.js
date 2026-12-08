/**
 * 插件索引的离线检查：不联网、不引入 DSH 的校验器。
 *
 * 官方的 `parseMarketIndex` 只在 DSH 安装里，装不进这个仓库的依赖；所以这里检查
 * 那些「一处写错整份索引就被拒」的硬规则，以及两处必须相等的值（图标文件要真的在、
 * engines 要和 package.json 一致）。
 *
 * 索引内容本身由 `tools/make-index.mjs` 从 package.json / locale / npm 发布时间生成，
 * 不手写——手写的迟早会漂。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
const index = JSON.parse(readFileSync(join(ROOT, 'site', 'index.json'), 'utf8'))

test('索引是格式 1，标题带 en（LocalizedText 必须有英文兜底）', () => {
  assert.equal(index.format, 1)
  assert.equal(typeof index.title.en, 'string')
  assert.ok(index.title.en.length > 0)
  assert.ok(Array.isArray(index.plugins) && index.plugins.length > 0)
})

test('索引里有本包，且版本号是合法 SemVer', () => {
  const entry = index.plugins.find(plugin => plugin.name === pkg.name)
  assert.ok(entry, `索引里没有 ${pkg.name}`)
  assert.ok(Array.isArray(entry.versions) && entry.versions.length > 0)
  const seen = new Set()
  for (const version of entry.versions) {
    assert.match(version.version, /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/, `版本号不合法：${version.version}`)
    assert.ok(!seen.has(version.version), `版本重复：${version.version}`)
    seen.add(version.version)
  }
})

test('每个版本的字段都齐，发布时间是 Unix 秒', () => {
  for (const plugin of index.plugins) {
    for (const version of plugin.versions) {
      assert.ok(Number.isInteger(version.publishTimestamp), `${plugin.name}@${version.version} 的 publishTimestamp 不是整数`)
      // 2020-09 之后、且不在未来（留一天余量）
      assert.ok(version.publishTimestamp > 1_600_000_000, 'publishTimestamp 看着像毫秒或乱填')
      assert.ok(version.publishTimestamp < Date.now() / 1000 + 86_400, 'publishTimestamp 在未来')
      assert.ok(['npm', 'git'].includes(version.source?.type), `source.type 不合法：${version.source?.type}`)
      if (version.source.type === 'git') {
        assert.match(version.source.commit ?? '', /^[0-9a-f]{40}$/, 'git 源的 commit 必须是 40 位十六进制')
      }
    }
  }
})

test('索引里的 engines.dsh 与 package.json 一字不差', () => {
  const entry = index.plugins.find(plugin => plugin.name === pkg.name)
  for (const version of entry.versions) {
    assert.equal(version.engines?.dsh, pkg.engines.dsh,
      '两处不一致，安装时的兼容性检查会和索引打架')
  }
})

test('图标文件真的存在、是 SVG、没超过大小上限', () => {
  const entry = index.plugins.find(plugin => plugin.name === pkg.name)
  assert.ok(entry.icon, '没有图标')
  const path = join(ROOT, 'site', entry.icon)
  const info = statSync(path)
  assert.ok(info.size > 0 && info.size < 256 * 1024, `图标大小异常：${info.size}`)
  assert.match(readFileSync(path, 'utf8').slice(0, 200), /<svg/i, '不是 SVG')
})

test('标题与描述和 locale 一致（卡片上显示的就是这些字）', () => {
  const en = JSON.parse(readFileSync(join(ROOT, 'locale', 'en.json'), 'utf8'))
  const entry = index.plugins.find(plugin => plugin.name === pkg.name)
  assert.equal(entry.title.en, en.meta.title)
  assert.equal(entry.description.en, en.meta.description)
})
