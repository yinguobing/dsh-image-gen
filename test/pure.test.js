import { test } from 'node:test'
import assert from 'node:assert/strict'

import { TURBO_STEPS, coerceParam, imageSize, mimeOf, translateRefs } from '../lib/pure.js'

test('translateRefs 把 @n 换成引擎认的 <Picture n>', () => {
  assert.equal(translateRefs('把 @1 的猫换成黑色', 2), '把 <Picture 1> 的猫换成黑色')
  assert.equal(translateRefs('@1 和 @2 融合', 2), '<Picture 1> 和 <Picture 2> 融合')
  assert.equal(translateRefs('没有引用', 3), '没有引用')
})

test('translateRefs 不碰不是引用的 @', () => {
  assert.equal(translateRefs('发到 a@b.com 或者 iPhone@x', 0), '发到 a@b.com 或者 iPhone@x')
})

test('translateRefs 越界要报错，不能静默丢引用', () => {
  assert.throws(() => translateRefs('@3 在这里', 2), /超出素材数量/)
  assert.throws(() => translateRefs('@1', 0), /没有素材/)
  assert.throws(() => translateRefs('@0', 2), /超出素材数量/)
})

test('coerceParam 接受界面和引擎都认的值', () => {
  assert.equal(coerceParam('width', 1024), 1024)
  assert.equal(coerceParam('width', '2752'), 2752)
  assert.equal(coerceParam('steps', 8), 8)
  assert.equal(coerceParam('batch', 4), 4)
  assert.equal(coerceParam('seed', -1), -1)
  assert.equal(TURBO_STEPS, 8)
})

test('coerceParam 拒绝越界、非整数、非数字', () => {
  assert.throws(() => coerceParam('width', 1000), /16 的倍数/)
  assert.throws(() => coerceParam('width', 5120), /超出范围/)
  assert.throws(() => coerceParam('height', 0), /超出范围/)
  assert.throws(() => coerceParam('batch', 99), /超出范围/)
  assert.throws(() => coerceParam('steps', 0), /超出范围/)
  assert.throws(() => coerceParam('seed', 1.5), /整数/)
  assert.throws(() => coerceParam('seed', 'abc'), /必须是数字/)
  assert.throws(() => coerceParam('seed', Number.NaN), /必须是数字/)
  assert.throws(() => coerceParam('temperature', 1), /未知参数/)
})

test('imageSize 认 png', () => {
  const png = Buffer.alloc(33)
  png.writeUInt8(0x89, 0)
  png.write('PNG', 1, 'ascii')
  png.writeUInt32BE(1152, 16)
  png.writeUInt32BE(1536, 20)
  assert.deepEqual(imageSize(png), { width: 1152, height: 1536 })
})

test('imageSize 认 webp（VP8X）', () => {
  const webp = Buffer.alloc(40)
  webp.write('RIFF', 0, 'ascii')
  webp.write('WEBP', 8, 'ascii')
  webp.write('VP8X', 12, 'ascii')
  const w = 1023
  const h = 767
  webp[24] = w & 0xff
  webp[25] = (w >> 8) & 0xff
  webp[26] = (w >> 16) & 0xff
  webp[27] = h & 0xff
  webp[28] = (h >> 8) & 0xff
  webp[29] = (h >> 16) & 0xff
  assert.deepEqual(imageSize(webp), { width: 1024, height: 768 })
})

test('imageSize 认不出就给 0，不抛', () => {
  assert.deepEqual(imageSize(Buffer.from('not an image at all')), { width: 0, height: 0 })
  assert.deepEqual(imageSize(Buffer.alloc(0)), { width: 0, height: 0 })
})

test('mimeOf 按扩展名给类型', () => {
  assert.equal(mimeOf('library/abc.png'), 'image/png')
  assert.equal(mimeOf('library/abc.jpg'), 'image/jpeg')
  assert.equal(mimeOf('library/abc.JPEG'), 'image/jpeg')
  assert.equal(mimeOf('library/abc.webp'), 'image/webp')
})
