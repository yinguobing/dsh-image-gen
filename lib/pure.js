/**
 * 纯逻辑：不碰文件、网络、进程、React。主机与测试共用。
 *
 * 为什么单独一个文件：这些函数是这个插件里唯一能被「喂一组输入、断言一个输出」
 * 的部分，而它们恰好是最容易出错的部分——序号翻译、参数校验、文件头解析。
 * 客户端那份纯函数（detectAt / sizeFor / 序号重排）**没有**搬进来：
 * client.js 是作为单个 bundle 被宿主模块系统直接求值的，相对导入不可用
 * （见 @deepseek-ai/dsh-client-modules：bundle 必须自包含）。
 */

/** Turbo 调度：8 步，CFG 1。换权重必须同步换这张表。 */
export const TURBO_SIGMAS = [1, 0.978453, 0.95418, 0.926626, 0.89508, 0.845148, 0.704534, 0.414568, 0]

/** sigma 表决定实际步数：表长 - 1。 */
export const TURBO_STEPS = TURBO_SIGMAS.length - 1

/** 参数边界。界面能造出来的值都在里面；AI 传超界的值要立刻被拒绝，而不是交给引擎。 */
export const LIMITS = {
  width: { min: 512, max: 2752, multiple: 16 },
  height: { min: 512, max: 2752, multiple: 16 },
  steps: { min: 1, max: 64, integer: true },
  cfg: { min: 0, max: 20 },
  seed: { min: -1, max: 4_294_967_295, integer: true },
  batch: { min: 1, max: 4, integer: true },
}

/**
 * 校验一个数值参数，返回归一化后的 number；越界抛错。
 * 错误文案要写到人能照着改：说清字段、边界、给了什么。
 */
export const coerceParam = (field, raw) => {
  const limit = LIMITS[field]
  if (limit === undefined) throw new Error(`未知参数 ${field}`)
  const value = Number(raw)
  if (!Number.isFinite(value)) throw new Error(`${field} 必须是数字，收到 ${JSON.stringify(raw)}`)
  if (limit.integer === true && !Number.isInteger(value)) throw new Error(`${field} 必须是整数，收到 ${value}`)
  if (value < limit.min || value > limit.max) {
    throw new Error(`${field} 超出范围：允许 ${limit.min}–${limit.max}，收到 ${value}`)
  }
  if (limit.multiple !== undefined && value % limit.multiple !== 0) {
    throw new Error(`${field} 必须是 ${limit.multiple} 的倍数，收到 ${value}`)
  }
  return value
}

/**
 * 面板里用户写 @1 / @2，引擎要的是 <Picture 1> / <Picture 2>。
 * 序号就是素材顺序；越界直接报错，不静默丢掉引用。
 */
export const translateRefs = (text, count) => String(text).replace(/@(\d+)/g, (match, digits) => {
  const n = Number(digits)
  if (n < 1 || n > count) {
    throw new Error(count === 0
      ? `提示词里的 ${match} 需要素材，但当前没有素材`
      : `提示词里的 ${match} 超出素材数量（当前 ${count} 张）`)
  }
  return `<Picture ${n}>`
})

/** 从文件头读宽高；认不出就留 0，界面会省略尺寸。 */
export const imageSize = bytes => {
  try {
    if (bytes.length > 24 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }
    }
    if (bytes[0] === 0xff && bytes[1] === 0xd8) {
      let offset = 2
      while (offset + 9 < bytes.length) {
        if (bytes[offset] !== 0xff) { offset += 1; continue }
        const marker = bytes[offset + 1]
        const length = bytes.readUInt16BE(offset + 2)
        if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
          return { width: bytes.readUInt16BE(offset + 7), height: bytes.readUInt16BE(offset + 5) }
        }
        offset += 2 + length
      }
    }
    if (bytes.length > 30 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') {
      if (bytes.toString('ascii', 12, 16) === 'VP8X') {
        const w = 1 + (bytes[24] | (bytes[25] << 8) | (bytes[26] << 16))
        const h = 1 + (bytes[27] | (bytes[28] << 8) | (bytes[29] << 16))
        return { width: w, height: h }
      }
    }
  } catch {
    // 认不出就当未知尺寸
  }
  return { width: 0, height: 0 }
}

/** 按扩展名给 content type：导入的图可能是 jpg / webp，之前一律当 png 发出去。 */
export const mimeOf = path => {
  const ext = String(path).split('.').pop()?.toLowerCase() ?? ''
  if (ext === 'jpg' || ext === 'jpeg') return 'image/jpeg'
  if (ext === 'webp') return 'image/webp'
  return 'image/png'
}
