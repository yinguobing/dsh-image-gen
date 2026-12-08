/**
 * 契约测试：不跑浏览器，只读源码。
 *
 * 这个地方反复出同一类 bug —— 界面写的和服务端写的对不上：
 *   - 客户端请求 `qwenImage.refData`，而那条路由早就删了（面板静默失败）
 *   - CSS 写 `.qt-dditem[aria-selected]`，JSX 给的是 `data-on`（选中项没有样式）
 * 静态检查比自觉可靠。
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const client = readFileSync(join(ROOT, 'client.js'), 'utf8')
const host = readFileSync(join(ROOT, 'index.js'), 'utf8')

const uniq = list => [...new Set(list)]

test('客户端请求的每条路由都真的注册了', () => {
  const used = uniq([...client.matchAll(/qwenImage\.(\w+)/g)].map(match => match[1]))
  const served = uniq([...host.matchAll(/'\/api\/qwenImage\.(\w+)'/g)].map(match => match[1]))
  assert.ok(used.length > 0, '没有从 client.js 里找到任何请求')
  const missing = used.filter(name => !served.includes(name))
  assert.deepEqual(missing, [], `client.js 请求了 host 没有的路由：${missing.join(', ')}`)
})

test('CSS 里用到的 data-* / aria-* 属性都真的被渲染了', () => {
  const cssStart = client.indexOf('const CSS = `')
  const cssEnd = client.indexOf('`', cssStart + 'const CSS = `'.length)
  assert.ok(cssStart > 0 && cssEnd > cssStart, '没找到 CSS 模板')
  const css = client.slice(cssStart, cssEnd)
  const jsx = client.slice(cssEnd)

  const attrs = uniq([
    ...[...css.matchAll(/\[(data-[a-z-]+)[\]=]/g)].map(match => match[1]),
    ...[...css.matchAll(/\[(aria-[a-z-]+)[\]=]/g)].map(match => match[1]),
  ])
  assert.ok(attrs.length > 0, 'CSS 里没有任何属性选择器？')
  const missing = attrs.filter(attr => !jsx.includes(`'${attr}'`))
  assert.deepEqual(missing, [], `CSS 选择了 ${missing.join(', ')}，但 JSX 从来没设置过它`)
})

test('CSS 里每个 cursor:pointer 的类都真的被渲染了（没有只剩样式的死人）', () => {
  const cssStart = client.indexOf('const CSS = `')
  const cssEnd = client.indexOf('`', cssStart + 'const CSS = `'.length)
  const css = client.slice(cssStart, cssEnd)
  const jsx = client.slice(cssEnd)

  const clickable = uniq(
    [...css.matchAll(/\.([a-z-]+)\s*\{[^}]*cursor:\s*(?:pointer|zoom-in)/g)].map(match => match[1]),
  )
  assert.ok(clickable.length > 10, '可点元素的类太少了，正则可能没匹配到')
  const orphaned = clickable.filter(name => !jsx.includes(name))
  assert.deepEqual(orphaned, [], `这些类只在 CSS 里有 cursor，JSX 里没有：${orphaned.join(', ')}`)
})
