/**
 * Host half of the Qwen-Image studio bundle.
 *
 * Owns the per-session draft (shared with the Client panel and with tools),
 * submits jobs to a local sd-server, tracks them, and keeps the generated
 * images in memory so the panel can show them.
 */
import { spawn } from 'node:child_process'
import { closeSync, openSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { createHash, randomUUID } from 'node:crypto'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const name = 'image-gen'
export const inject = ['tools', 'connection']

const PKG_DIR = dirname(fileURLToPath(import.meta.url))

/** Turbo schedule shipped with Qwen-Image-2.1-Turbo; 8 steps, CFG 1. */
const TURBO_SIGMAS = [1, 0.978453, 0.95418, 0.926626, 0.89508, 0.845148, 0.704534, 0.414568, 0]
const SIZES = {
  '1:1': [1024, 1024],
  '1:1-2k': [2048, 2048],
  '3:2': [1536, 1024],
  '2:3': [1024, 1536],
  '16:9': [1792, 1024],
  '9:16': [1024, 1792],
}

const DEFAULT_DRAFT = {
  prompt: '',
  negativePrompt: '',
  /** 图库条目 id；空数组就是文生图 */
  refs: [],
  width: 1024,
  height: 1024,
  steps: 8,
  cfg: 1,
  seed: -1,
  batch: 1,
}

const MAX_JOBS = 240
const POLL_MS = 700

export function apply(ctx, config = {}) {
  // 机器相关的路径不适合写进随仓库发布的 patch：允许 ~/.config 覆盖它。
  const localConfig = (() => {
    try {
      return JSON.parse(readFileSync(join(homedir(), '.config', 'dsh-image-gen.json'), 'utf8'))
    } catch {
      return {}
    }
  })()
  const setting = key => localConfig[key] ?? config[key]

  const base = String(setting('serverUrl') ?? 'http://127.0.0.1:8899').replace(/\/+$/, '')
  const outputDir = String(setting('outputDir') ?? join(process.cwd(), 'out', 'qwen-image'))
  const apiKey = String(setting('apiKey') ?? '')

  // ------------------------------------------------------------ sd-server 进程
  //
  // 面板上的「启动」按钮要按需拉起 sd-server。启动参数全部来自配置，
  // 插件不猜任何路径；进程是宿主进程的子进程，插件卸载时一并收掉。

  const serverBin = String(setting('serverBin') ?? '')
  const serverArgs = Array.isArray(setting('serverArgs')) ? setting('serverArgs').map(String) : []
  const autoStart = setting('autoStart') === true

  let child
  let serverError
  const server = { status: 'stopped', pid: undefined, error: undefined }
  /** 我们自己的进程 id：插件记着句柄，或从 pid 文件认领回来的。
   *  不是我们起的服务，能出图但停不掉，界面要如实说明。 */
  let ownedPid

  const setServer = (status, patch = {}) => {
    server.status = status
    server.pid = patch.pid
    server.error = patch.error
  }

  const ping = async () => {
    try {
      const response = await fetch(`${base}/sdcpp/v1/capabilities`, {
        signal: AbortSignal.timeout(2000),
        headers: apiKey === '' ? {} : { authorization: `Bearer ${apiKey}` },
      })
      return response.ok
    } catch {
      return false
    }
  }

  const waitReady = async (timeoutMs = 90_000) => {
    const deadline = Date.now() + timeoutMs
    while (Date.now() < deadline) {
      if (child !== undefined && child.exitCode !== null) return false
      if (await ping()) return true
      await new Promise(resolve => setTimeout(resolve, 600))
    }
    return false
  }

  const startServer = async () => {
    if (await ping()) {
      setServer('ready')
      return server
    }
    if (serverBin === '') {
      setServer('error', { error: '未配置 serverBin：需要自己启动 sd-server，或填上 serverBin 让面板代劳' })
      return server
    }
    if (child !== undefined && child.exitCode === null) {
      setServer('starting', { pid: child.pid })
      return server
    }
    serverError = undefined
    // 服务的 stderr 是唯一的现场：崩溃时没有它就只剩一个 core dump。
    let logFd
    try {
      logFd = openSync(join(outputDir, 'sd-server.log'), 'a')
    } catch {
      logFd = undefined
    }
    const spawned = spawn(serverBin, serverArgs, {
      stdio: logFd === undefined ? 'ignore' : ['ignore', logFd, logFd],
      detached: false,
    })
    if (logFd !== undefined) closeSync(logFd)
    // 句柄只活在内存里；落个 pid 文件，插件重载之后还能把它停掉。
    if (spawned.pid !== undefined) {
      ownedPid = spawned.pid
      void writeFile(join(outputDir, 'sd-server.pid'), String(spawned.pid)).catch(() => {})
    }
    child = spawned
    setServer('starting', { pid: spawned.pid })
    spawned.once('exit', (code, signal) => {
      void rm(join(outputDir, 'sd-server.pid'), { force: true }).catch(() => {})
      failRunning(`服务已退出（code ${code ?? signal}）`)
      if (child === spawned) {
        child = undefined
        setServer(server.status === 'stopping' ? 'stopped' : 'error', {
          error: server.status === 'stopping' ? undefined : `进程退出（code ${code ?? signal}）`,
        })
      }
    })
    spawned.once('error', error => {
      serverError = String(error?.message ?? error)
      if (child === spawned) child = undefined
      setServer('error', { error: serverError })
    })
    const ready = await waitReady()
    if (ready) setServer('ready', { pid: spawned.pid })
    else if (server.status === 'starting') setServer('error', { pid: spawned.pid, error: '启动超时，模型可能加载失败' })
    return server
  }

  /** 从 pid 文件里捞出插件自己起的那个进程（插件重载后句柄已丢）。 */
  const adoptPid = async () => {
    if (ownedPid !== undefined) return ownedPid
    if (serverBin === '') return undefined
    let pid
    try {
      pid = Number((await readFile(join(outputDir, 'sd-server.pid'), 'utf8')).trim())
    } catch {
      return undefined
    }
    if (!Number.isInteger(pid) || pid <= 0) return undefined
    try {
      // 核对命令行，避免 pid 被系统复用后误杀别人的进程
      const cmdline = await readFile(`/proc/${pid}/cmdline`, 'utf8')
      if (!cmdline.includes(serverBin)) return undefined
      process.kill(pid, 0)
      ownedPid = pid
      return pid
    } catch {
      return undefined
    }
  }

  const stopServer = async () => {
    if (child === undefined || child.exitCode !== null) {
      const pid = await adoptPid()
      if (pid !== undefined) {
        setServer('stopping', { pid })
        try { process.kill(pid, 'SIGTERM') } catch { /* 已经没了 */ }
        const deadline = Date.now() + 10_000
        while (Date.now() < deadline) {
          try { process.kill(pid, 0) } catch { break }
          await new Promise(resolve => setTimeout(resolve, 200))
        }
        try { process.kill(pid, 'SIGKILL') } catch { /* 已经没了 */ }
        void rm(join(outputDir, 'sd-server.pid'), { force: true }).catch(() => {})
        ownedPid = undefined
        setServer('stopped')
        return server
      }
    }
    if (child !== undefined && child.exitCode === null) {
      setServer('stopping', { pid: child.pid })
      child.kill('SIGTERM')
      const deadline = Date.now() + 10_000
      while (Date.now() < deadline && child !== undefined && child.exitCode === null) {
        await new Promise(resolve => setTimeout(resolve, 200))
      }
      if (child !== undefined && child.exitCode === null) child.kill('SIGKILL')
      child = undefined
      ownedPid = undefined
    }
    setServer((await ping()) ? 'ready' : 'stopped')
    return server
  }

  ctx.effect(() => () => {
    if (child !== undefined && child.exitCode === null) child.kill('SIGTERM')
  }, 'image-gen: reap sd-server')

  void (async () => {
    if (await ping()) setServer('ready', { pid: child?.pid })
    else if (autoStart) await startServer()
    else setServer('stopped')
  })()

  /** sessionId -> { draft, jobs } */
  const sessions = new Map()
  /** "jobId:index" -> { buffer?, path, mime } */
  const images = new Map()

  const stateOf = sessionId => {
    let entry = sessions.get(sessionId)
    if (entry === undefined) {
      entry = { draft: { ...DEFAULT_DRAFT }, library: [] }
      sessions.set(sessionId, entry)
    }
    return entry
  }

  // ---------------------------------------------------------------- sd-server

  const call = async (path, init = {}) => {
    const headers = { 'content-type': 'application/json', ...(init.headers ?? {}) }
    if (apiKey !== '') headers.authorization = `Bearer ${apiKey}`
    // 进程卡死（内核里 dump core）时连接会一直挂着，必须自带超时，
    // 否则轮询永远不返回，面板就一直停在「显影中」。
    let response
    try {
      response = await fetch(`${base}${path}`, {
        ...init, headers, signal: init.signal ?? AbortSignal.timeout(20_000),
      })
    } catch (cause) {
      // agent 或人看到的第一句话必须说明缺什么，而不是 fetch failed。
      throw new Error(
        `连不上 sd-server（${base}）：${cause?.message ?? cause}。`
        + '引擎要先部署并启动，见插件的 docs/ENGINE.md；面板上的「启动服务」需要配置 serverBin。',
      )
    }
    const text = await response.text()
    let payload
    try {
      payload = text === '' ? {} : JSON.parse(text)
    } catch {
      payload = { raw: text }
    }
    if (!response.ok) {
      const detail = payload?.error?.message ?? payload?.error ?? text.slice(0, 300)
      throw new Error(`sd-server ${response.status}: ${typeof detail === 'string' ? detail : JSON.stringify(detail)}`)
    }
    return payload
  }

  // 只输出规范 JSON：undefined 不算 lossless JSON，可选字段缺省即省略。
  const stateFile = join(outputDir, 'studio-state.json')
  let saveTimer

  const save = () => {
    if (saveTimer !== undefined) return
    saveTimer = setTimeout(() => {
      saveTimer = undefined
      const payload = { version: 2, sessions: {} }
      for (const [id, entry] of sessions) {
        payload.sessions[id] = {
          draft: entry.draft,
          draftBy: entry.draftBy,
          promptBy: entry.promptBy,
          library: entry.library,
        }
      }
      void mkdir(outputDir, { recursive: true })
        .then(() => writeFile(stateFile, JSON.stringify(payload)))
        .catch(() => {})
    }, 400)
    saveTimer.unref?.()
  }

  const hydrate = async () => {
    try {
      const parsed = JSON.parse(await readFile(stateFile, 'utf8'))
      for (const [id, entry] of Object.entries(parsed?.sessions ?? {})) {
        const library = Array.isArray(entry.library)
          ? entry.library.slice(0, MAX_JOBS)
          : migrateJobs(entry)
        const restored = { ...DEFAULT_DRAFT, ...(entry.draft ?? {}) }
        // 老草稿里的 mode / refImage 已经由 refs 取代，迁移后丢掉
        delete restored.mode
        delete restored.refImage
        sessions.set(id, {
          draft: restored,
          draftBy: entry.draftBy ?? 'human',
          promptBy: entry.promptBy ?? entry.draftBy ?? 'human',
          library,
        })
        // 老结构里的 refImage 变成一条导入条目，并挂在素材上
        if (Array.isArray(entry.library) === false && entry.draft?.refImage) {
          const item = {
            id: itemId(entry.draft.refImage),
            kind: 'imported',
            path: entry.draft.refImage,
            width: 0, height: 0,
            createdAt: Date.now(),
          }
          sessions.get(id).library.unshift(item)
          sessions.get(id).draft.refs = [item.id]
        }
      }
    } catch {
      // 首次运行、文件缺失或损坏都按空状态开始。
    }
  }

  /** 老的 jobs[] 摊平成图库条目：一帧一图，批量出图拆成多条。 */
  const migrateJobs = entry => {
    const out = []
    const jobs = Array.isArray(entry.jobs) ? entry.jobs : []
    for (const job of jobs) {
      for (const image of job.images ?? []) {
        out.push({
          id: image.key ?? `${job.id}:${image.index ?? 0}`,
          kind: 'generated',
          path: image.path,
          width: job.params?.width ?? 0,
          height: job.params?.height ?? 0,
          prompt: job.prompt ?? '',
          params: job.params,
          refs: [],
          who: job.who,
          createdAt: job.createdAt ?? Date.now(),
          seconds: job.seconds,
        })
      }
    }
    return out
  }

  const itemId = seed => `img_${createHash('sha1').update(String(seed)).digest('hex').slice(0, 12)}`

  const imageEntry = async key => {
    const known = images.get(key)
    if (known?.buffer !== undefined) return known
    let path = known?.path
    if (path === undefined) {
      // 重启后内存里没有缓存，按 id 去图库找相对路径
      for (const entry of sessions.values()) {
        const item = entry.library.find(candidate => candidate.id === key)
        if (item !== undefined) { path = join(outputDir, item.path); break }
      }
    }
    if (path === undefined) return undefined
    try {
      const buffer = await readFile(path)
      const entry = { buffer, path, mime: 'image/png' }
      images.set(key, entry)
      return entry
    } catch {
      return undefined
    }
  }

  const view = sessionId => {
    const entry = stateOf(sessionId)
    const running = runningJob(sessionId)
    const value = {
      draft: entry.draft,
      draftBy: entry.draftBy ?? 'human',
      promptBy: entry.promptBy ?? entry.draftBy ?? 'human',
      library: entry.library.map(item => {
        const value = {
          id: item.id,
          kind: item.kind,
          width: item.width,
          height: item.height,
          createdAt: item.createdAt,
        }
        if (typeof item.prompt === 'string' && item.prompt !== '') value.prompt = item.prompt
        if (item.params != null) value.params = item.params
        if (Array.isArray(item.refs) && item.refs.length > 0) value.refs = item.refs
        if (item.who != null) value.who = item.who
        if (typeof item.seconds === 'number') value.seconds = item.seconds
        return value
      }),
      server: {
        status: server.status,
        pid: server.pid ?? ownedPid ?? null,
        error: server.error ?? null,
        manageable: serverBin !== '',
        owned: ownedPid !== undefined || child !== undefined,
      },
    }
    if (running !== null) value.running = running
    return value
  }

  /** Poll one job to a terminal state, storing images and updating the record. */
  // 服务进程没了，正在跑的任务不可能再有结果，立刻判失败并说明原因。
  /** 正在跑的那一次执行；跑完变成图库条目，这里清空。 */
  const runs = new Map()
  const runningJob = sessionId => {
    const run = runs.get(sessionId)
    if (run === undefined) return null
    const value = { id: run.id, who: run.who, prompt: run.prompt, params: run.params }
    if (run.progress != null) value.progress = run.progress
    if (typeof run.error === 'string') value.error = run.error
    value.status = run.status
    return value
  }

  const failRunning = reason => {
    for (const [sessionId, run] of runs) {
      run.status = 'failed'
      run.error = reason
      delete run.progress
      // 失败留一会儿让面板读到，然后消失
      setTimeout(() => { if (runs.get(sessionId) === run) runs.delete(sessionId) }, 15_000)
    }
  }

  const track = async (sessionId, run) => {
    const entry = stateOf(sessionId)
    const deadline = Date.now() + 15 * 60 * 1000
    while (Date.now() < deadline) {
      let job
      try {
        job = await call(`/sdcpp/v1/jobs/${encodeURIComponent(run.id)}`)
      } catch (error) {
        run.status = 'failed'
        run.error = String(error?.message ?? error)
        return run
      }
      run.progress = job.progress ?? null
      if (job.status === 'completed') {
        const seconds = job.started != null && job.completed != null
          ? Math.round((job.completed - job.started) / 100) / 10
          : undefined
        const stamp = new Date(run.createdAt).toISOString().replace(/[:.]/g, '-').slice(0, 19)
        await mkdir(outputDir, { recursive: true })
        const added = []
        for (const image of job.result?.images ?? []) {
          const index = image.index ?? added.length
          const buffer = Buffer.from(image.b64_json, 'base64')
          const name = `${stamp}-${run.who}-${index}.png`
          await writeFile(join(outputDir, name), buffer)
          const item = {
            id: itemId(`${run.id}:${index}`),
            kind: 'generated',
            path: name,
            width: run.params.width,
            height: run.params.height,
            prompt: run.prompt,
            params: run.params,
            refs: [...run.refs],
            who: run.who,
            createdAt: run.createdAt,
          }
          if (seconds !== undefined) item.seconds = seconds
          images.set(item.id, { buffer, path: join(outputDir, name), mime: 'image/png' })
          entry.library.unshift(item)
          added.push(item)
        }
        if (entry.library.length > MAX_JOBS) entry.library.length = MAX_JOBS
        runs.delete(sessionId)
        save()
        return { status: 'completed', items: added, seconds }
      }
      if (job.status === 'failed' || job.status === 'cancelled') {
        run.status = job.status
        run.error = job.error?.message ?? job.error?.code ?? job.status
        save()
        return { status: job.status, error: run.error }
      }
      await new Promise(resolve => setTimeout(resolve, POLL_MS))
    }
    run.status = 'failed'
    run.error = 'timeout waiting for the job'
    return { status: 'failed', error: run.error }
  }

  /**
   * 面板里用户写 @1 / @2，引擎要的是 <Picture 1> / <Picture 2>。
   * 序号就是素材顺序，越界直接报错，不静默丢掉引用。
   */
  const translateRefs = (text, count) => String(text).replace(/@(\d+)/g, (match, digits) => {
    const n = Number(digits)
    if (n < 1 || n > count) {
      throw new Error(count === 0
        ? `提示词里的 ${match} 需要素材，但当前没有素材`
        : `提示词里的 ${match} 超出素材数量（当前 ${count} 张）`)
    }
    return `<Picture ${n}>`
  })

  const submit = async (sessionId, who, overrides) => {
    const entry = stateOf(sessionId)
    const draft = { ...entry.draft, ...overrides }
    if (typeof draft.prompt !== 'string' || draft.prompt.trim() === '') {
      throw new Error('prompt is empty')
    }
    if (runs.has(sessionId)) throw new Error('上一张还在跑')
    const refIdsForPrompt = Array.isArray(draft.refs) ? draft.refs : []
    const body = {
      prompt: translateRefs(draft.prompt, refIdsForPrompt.length),
      negative_prompt: draft.negativePrompt ?? '',
      width: draft.width,
      height: draft.height,
      seed: draft.seed,
      batch_count: draft.batch,
      sample_params: {
        sample_method: 'euler',
        sample_steps: draft.steps,
        custom_sigmas: TURBO_SIGMAS,
        guidance: { txt_cfg: draft.cfg },
      },
      output_format: 'png',
      preview: 'none',
    }
    // 素材按图库 id 取出内容；一张也没有就是纯文生图
    const refIds = Array.isArray(draft.refs) ? draft.refs : []
    if (refIds.length > 0) {
      const blobs = []
      for (const id of refIds) {
        const hit = await imageEntry(id)
        if (hit == null) throw new Error(`素材 ${id} 已经不在了`)
        blobs.push(hit.buffer.toString('base64'))
      }
      body.ref_images = blobs
    }
    const accepted = await call('/sdcpp/v1/img_gen', { method: 'POST', body: JSON.stringify(body) })
    const id = accepted.id ?? accepted.job_id ?? accepted.jobId
    if (typeof id !== 'string') throw new Error('sd-server returned no job id')
    const run = {
      id,
      who,
      status: 'queued',
      prompt: draft.prompt,
      params: { width: draft.width, height: draft.height, steps: draft.steps, cfg: draft.cfg, seed: draft.seed, batch: draft.batch },
      refs: refIds,
      createdAt: Date.now(),
    }
    runs.set(sessionId, run)
    return track(sessionId, run)
  }

  const merge = (sessionId, patch, by = 'human') => {
    const entry = stateOf(sessionId)
    const next = { ...entry.draft }
    for (const field of Object.keys(DEFAULT_DRAFT)) {
      const value = patch[field]
      if (value === undefined || value === null) continue
      if (field === 'refs') {
        if (!Array.isArray(value)) continue
        const known = new Set(entry.library.map(item => item.id))
        next.refs = value.map(String).filter(id => known.has(id))
        continue
      }
      if (field === 'prompt' || field === 'negativePrompt') next[field] = String(value)
      else next[field] = Number(value)
    }
    entry.draft = next
    entry.draftBy = by
    if (Object.prototype.hasOwnProperty.call(patch, 'prompt')) entry.promptBy = by
    save()
    return next
  }

  // ---------------------------------------------------------------- routes

  const json = (value, status = 200) => Response.json(value, { status, headers: { 'cache-control': 'no-store' } })

  const routeOn = (cx, path, methods, handler) => {
    cx.effect(() => cx.connection.fetch.register({
      path,
      methods,
      requestBody: 'buffered',
      fetch: async request => {
        try {
          const url = new URL(request.url)
          const body = methods.includes('POST') ? await request.json().catch(() => ({})) : {}
          return json(await handler({ url, body }))
        } catch (error) {
          return json({ error: String(error?.message ?? error) }, 400)
        }
      },
    }), `image-gen: ${path}`)
  }
  const route = (path, methods, handler) => routeOn(ctx, path, methods, handler)

  const sessionFrom = url => url.searchParams.get('session') ?? 'default'

  // 「拿这张继续改」：把生成结果变成参考图，草稿切到编辑模式。
  /** 从文件头读宽高；认不出就留 0，界面会省略尺寸。 */
  const imageSize = bytes => {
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

  // 导入一张磁盘上的图，成为图库条目（kind=imported）。
  const importBuffer = async (sessionId, bytes, ext) => {
    const entry = stateOf(sessionId)
    const name = createHash('sha1').update(bytes).digest('hex').slice(0, 16)
    const safeExt = ['png', 'jpg', 'jpeg', 'webp'].includes(String(ext).toLowerCase())
      ? String(ext).toLowerCase().replace('jpeg', 'jpg')
      : 'png'
    await mkdir(join(outputDir, 'library'), { recursive: true })
    const path = join('library', `${name}.${safeExt}`)
    await writeFile(join(outputDir, path), bytes)
    const size = imageSize(bytes)
    const item = {
      id: itemId(`import:${name}`),
      kind: 'imported',
      path,
      width: size.width,
      height: size.height,
      createdAt: Date.now(),
    }
    entry.library.unshift(item)
    images.set(item.id, { buffer: bytes, path: join(outputDir, path), mime: `image/${safeExt}` })
    save()
    return item
  }

  route('/api/qwenImage.import', ['POST'], async ({ url, body }) => {
    const sessionId = sessionFrom(url)
    if (typeof body?.path === 'string' && body.path !== '') {
      const bytes = await readFile(body.path)
      const ext = body.path.split('.').pop() ?? 'png'
      const item = await importBuffer(sessionId, bytes, ext)
      return { item, state: view(sessionId) }
    }
    const dataUrl = String(body?.dataUrl ?? '')
    const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl)
    if (match == null) throw new Error('只接受 png / jpeg / webp 的 data URL')
    const bytes = Buffer.from(match[2], 'base64')
    if (bytes.length > 12 * 1024 * 1024) throw new Error('图片不能超过 12 MB')
    const item = await importBuffer(sessionId, bytes, match[1])
    return { item, state: view(sessionId) }
  })

  route('/api/qwenImage.state', ['GET'], ({ url }) => view(sessionFrom(url)))
  route('/api/qwenImage.draft', ['POST'], ({ url, body }) => {
    const draft = merge(sessionFrom(url), body?.patch ?? body ?? {}, 'human')
    return { draft }
  })
  route('/api/qwenImage.generate', ['POST'], async ({ url, body }) => {
    const result = await submit(sessionFrom(url), 'human', body?.overrides ?? {})
    return { result, state: view(sessionFrom(url)) }
  })
  // 「改写」需要会话控制器；没有它的 profile 里不注册这条路，插件的其它部分照常工作。
  ctx.inject(['sessionController'], scoped => {
    routeOn(scoped, '/api/qwenImage.rewrite', ['POST'], async ({ url }) => {
      const sessionId = sessionFrom(url)
      const draft = sessions.get(sessionId)?.draft ?? {}
      const prompt = String(draft.prompt ?? '').trim()
      if (prompt === '') throw new Error('提示词是空的，没有可改写的对象')
      const controller = scoped.sessionController
      const guide = /[\u4e00-\u9fff]/.test(prompt)
        ? join(PKG_DIR, 'prompts', 'qwen-image-rewrite-zh.md')
        : join(PKG_DIR, 'prompts', 'qwen-image-rewrite-en.md')
      // 和浏览器里打字发送是同一个入口：会话因此多一个普通回合，agent 被唤醒。
      await controller.prompt({
        requestId: randomUUID(),
        sessionId,
        mode: 'queue',
        content: [{
          type: 'text',
          text: [
            '（面板上的「改写」按钮）',
            `请按 ${guide} 里的官方规范改写当前草稿的提示词。`,
            '改完用 image_set_params 直接写回草稿，不要解释改写理由，不要动其它参数。',
          ].join(''),
        }],
      }, AbortSignal.timeout(15_000))
      return { queued: true }
    })
  })

  route('/api/qwenImage.server', ['POST'], ({ body }) => {
    // 启停要几十秒（模型加载），路由立刻返回，状态靠轮询追。
    const action = body?.action
    if (action === 'start') {
      if (server.status !== 'starting') { setServer('starting'); void startServer() }
    } else if (action === 'stop') {
      if (server.status !== 'stopping') { setServer('stopping'); void stopServer() }
    } else {
      throw new Error('action must be start or stop')
    }
    return { server: { status: server.status, pid: server.pid ?? null, error: server.error ?? null } }
  })
  // 图片走 JSON + base64：二进制响应要穿过连接层，实测不可靠；JSON 是已验证的通道。
  route('/api/qwenImage.imageData', ['GET'], async ({ url }) => {
    const key = url.searchParams.get('key') ?? ''
    const hit = await imageEntry(key)
    if (hit === undefined) throw new Error(`image ${key} is no longer available`)
    return { key, mime: hit.mime, b64: hit.buffer.toString('base64') }
  })


  // ---------------------------------------------------------------- tools

  const describeToolResult = result => {
    const items = result.items ?? []
    const value = {
      status: result.status,
      paths: items.map(item => join(outputDir, item.path)),
      ids: items.map(item => item.id),
      params: items[0]?.params ?? {},
    }
    // 可选字段为 null 会被 output.schema（type: string / number）判为非法，缺省即省略。
    if (typeof result.seconds === 'number') value.seconds = result.seconds
    if (typeof result.error === 'string') value.error = result.error
    return value
  }

  const resultSchema = {
    type: 'object',
    additionalProperties: false,
    properties: {
      status: { type: 'string' },
      seconds: { type: 'number' },
      paths: { type: 'array', items: { type: 'string' } },
      ids: { type: 'array', items: { type: 'string' } },
      params: { type: 'object', additionalProperties: true },
      error: { type: 'string' },
    },
    required: ['status', 'paths', 'ids', 'params'],
  }

  const renderResult = (args, value) => {
    const lines = [`image ${value.status}${value.seconds != null ? ` in ${value.seconds}s` : ''}`]
    value.paths.forEach((path, i) => lines.push(`saved: ${path}  (${value.ids[i]})`))
    if (value.error != null) lines.push(`error: ${value.error}`)
    return [{ type: 'text', text: lines.join('\n') }]
  }

  const sessionOf = exec => {
    const id = exec.agent?.session?.id
    if (id === undefined) throw new Error('this tool needs an owning session')
    return id
  }

  const numericOrString = {
    prompt: { type: 'string' },
    negativePrompt: { type: 'string' },
    width: { type: 'number' },
    height: { type: 'number' },
    steps: { type: 'number' },
    cfg: { type: 'number' },
    seed: { type: 'number' },
    batch: { type: 'number' },
  }

  void hydrate()
  void adoptPid()

  ctx.tools.register({
    name: 'image_import',
    description:
      'Import a local image file into the workbench library so it can be used as a reference image. '
      + 'Returns the new library id; pass that id in refs to image_generate or image_set_params.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        path: { type: 'string', description: 'Absolute path to a png, jpeg or webp file on this machine.' },
      },
      required: ['path'],
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: { id: { type: 'string' }, path: { type: 'string' } },
        required: ['id', 'path'],
      },
      render: (args, value) => [{ type: 'text', text: `imported ${value.id} <- ${value.path}` }],
    },
    async execute(args, exec) {
      const sessionId = sessionOf(exec)
      const source = String(args?.path ?? '')
      if (source === '') throw new Error('path is empty')
      const bytes = await readFile(source)
      const item = await importBuffer(sessionId, bytes, source.split('.').pop() ?? 'png')
      return { id: item.id, path: join(outputDir, item.path) }
    },
  })

  ctx.tools.register({
    name: 'image_generate',
    description:
      'Generate an image with the local Qwen-Image 2.1 model using the session draft, optionally overriding fields for this call only. '
      + 'Requires a running sd-server (stable-diffusion.cpp) at the configured serverUrl; the plugin does not load models itself. '
      + 'Pass refs with library ids (see image_history) to edit those images instead of generating from scratch. '
      + 'The result appears in the image workbench panel that the human sees, together with the parameters used.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        prompt: { type: 'string', description: 'Override the draft prompt for this call.' },
        negativePrompt: { type: 'string', description: 'Override the draft negative prompt.' },
        width: { type: 'number', description: 'Image width in pixels; multiples of 16, 1024-2752.' },
        height: { type: 'number', description: 'Image height in pixels; multiples of 16, 1024-2752.' },
        steps: { type: 'number', description: 'Denoising steps. The Turbo schedule expects 8.' },
        cfg: { type: 'number', description: 'Text guidance scale. The Turbo schedule expects 1.' },
        seed: { type: 'number', description: 'Random seed; -1 picks one.' },
        batch: { type: 'number', description: 'How many images to render (1-4).' },
        refs: { type: 'array', items: { type: 'string' }, description: 'Library ids to use as reference images for this call only.' },
      },
    },
    output: { schema: resultSchema, render: renderResult },
    async execute(args, exec) {
      const sessionId = sessionOf(exec)
      const result = await submit(sessionId, 'ai', args ?? {})
      return describeToolResult(result)
    },
  })

  ctx.tools.register({
    name: 'image_set_params',
    description:
      'Change the shared image draft. The human sees every change in the workbench panel, and their next Generate click uses it. '
      + 'refs is the list of library ids used as reference images; an empty list means plain text-to-image. '
      + 'Only the draft changes; rendering needs a running sd-server.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        ...numericOrString,
        refs: { type: 'array', items: { type: 'string' }, description: 'Replace the draft reference list with these library ids; [] clears it.' },
      },
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (args, value) => [{ type: 'text', text: `draft: ${JSON.stringify(value)}` }],
    },
    async execute(args, exec) {
      return merge(sessionOf(exec), args ?? {}, 'ai')
    },
  })

  ctx.tools.register({
    name: 'image_history',
    description:
      'Read the shared image workbench state: the draft and the library entries, newest first. '
      + 'Use the ids you get here as refs for image_generate or image_set_params. '
      + 'Works without the engine running; it reads the plugin state only.',
    parameters: { type: 'object', additionalProperties: false, properties: {} },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          draft: { type: 'object', additionalProperties: true },
          draftBy: { type: 'string' },
          promptBy: { type: 'string' },
          server: { type: 'object', additionalProperties: true },
          running: { type: 'object', additionalProperties: true },
          library: { type: 'array', items: { type: 'object', additionalProperties: true } },
        },
        required: ['draft', 'library'],
      },
      render: (args, value) => [{
        type: 'text',
        text: `draft ${JSON.stringify(value.draft)}\n` + value.library
          .map(item => `${item.id} ${item.kind} ${item.width}x${item.height} ${(item.prompt ?? item.path ?? '').slice(0, 60)}`)
          .join('\n'),
      }],
    },
    async execute(args, exec) {
      return view(sessionOf(exec))
    },
  })
}
