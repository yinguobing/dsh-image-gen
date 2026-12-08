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
import { mkdir, readFile, writeFile } from 'node:fs/promises'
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
  mode: 'generate',
  refImage: '',
  width: 1024,
  height: 1024,
  steps: 8,
  cfg: 1,
  seed: -1,
  batch: 1,
}

const MAX_JOBS = 40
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
    child = spawned
    setServer('starting', { pid: spawned.pid })
    spawned.once('exit', (code, signal) => {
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

  const stopServer = async () => {
    if (child !== undefined && child.exitCode === null) {
      setServer('stopping', { pid: child.pid })
      child.kill('SIGTERM')
      const deadline = Date.now() + 10_000
      while (Date.now() < deadline && child !== undefined && child.exitCode === null) {
        await new Promise(resolve => setTimeout(resolve, 200))
      }
      if (child !== undefined && child.exitCode === null) child.kill('SIGKILL')
      child = undefined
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
      entry = { draft: { ...DEFAULT_DRAFT }, jobs: [] }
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
  const describe = job => {
    const value = {
      id: job.id,
      status: job.status,
      who: job.who,
      prompt: job.prompt,
      params: job.params,
      createdAt: job.createdAt,
      images: job.images ?? [],
    }
    if (typeof job.seconds === 'number') value.seconds = job.seconds
    if (typeof job.error === 'string') value.error = job.error
    if (job.progress != null) value.progress = job.progress
    return value
  }

  const stateFile = join(outputDir, 'studio-state.json')
  let saveTimer

  const save = () => {
    if (saveTimer !== undefined) return
    saveTimer = setTimeout(() => {
      saveTimer = undefined
      const payload = { version: 1, sessions: {} }
      for (const [id, entry] of sessions) payload.sessions[id] = { draft: entry.draft, draftBy: entry.draftBy, promptBy: entry.promptBy, jobs: entry.jobs }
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
        sessions.set(id, {
          draft: { ...DEFAULT_DRAFT, ...(entry.draft ?? {}) },
          draftBy: entry.draftBy ?? 'human',
          promptBy: entry.promptBy ?? entry.draftBy ?? 'human',
          jobs: Array.isArray(entry.jobs) ? entry.jobs.slice(0, MAX_JOBS) : [],
        })
        for (const job of entry.jobs ?? []) {
          for (const image of job.images ?? []) images.set(image.key, { path: image.path, mime: 'image/png' })
        }
      }
    } catch {
      // 首次运行、文件缺失或损坏都按空状态开始。
    }
  }

  const imageEntry = async key => {
    const known = images.get(key)
    if (known?.buffer !== undefined) return known
    const path = known?.path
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
    return {
      draft: entry.draft,
      draftBy: entry.draftBy ?? 'human',
      promptBy: entry.promptBy ?? entry.draftBy ?? 'human',
      jobs: entry.jobs.map(describe),
      server: { status: server.status, pid: server.pid ?? null, error: server.error ?? null, manageable: serverBin !== '' },
    }
  }

  const imageUrl = key => `api/qwenImage.image?key=${encodeURIComponent(key)}`

  /** Poll one job to a terminal state, storing images and updating the record. */
  // 服务进程没了，正在跑的任务不可能再有结果，立刻判失败并说明原因。
  const failRunning = reason => {
    let touched = false
    for (const entry of sessions.values()) {
      for (const job of entry.jobs) {
        if (job.status === 'queued' || job.status === 'generating') {
          job.status = 'failed'
          job.error = reason
          delete job.progress
          touched = true
        }
      }
    }
    if (touched) save()
  }

  const track = async (sessionId, record) => {
    const entry = stateOf(sessionId)
    const deadline = Date.now() + 15 * 60 * 1000
    while (Date.now() < deadline) {
      let job
      try {
        job = await call(`/sdcpp/v1/jobs/${encodeURIComponent(record.id)}`)
      } catch (error) {
        record.status = 'failed'
        record.error = String(error?.message ?? error)
        return record
      }
      record.progress = job.progress ?? null
      if (job.status === 'completed') {
        record.status = 'completed'
        record.seconds = job.started != null && job.completed != null
          ? Math.round((job.completed - job.started) / 100) / 10
          : null
        const list = job.result?.images ?? []
        const stamp = new Date(record.createdAt).toISOString().replace(/[:.]/g, '-').slice(0, 19)
        await mkdir(outputDir, { recursive: true })
        const saved = []
        for (const image of list) {
          const index = image.index ?? saved.length
          const buffer = Buffer.from(image.b64_json, 'base64')
          const key = `${record.id}:${index}`
          const path = join(outputDir, `${stamp}-${record.who}-${index}.png`)
          await writeFile(path, buffer)
          images.set(key, { buffer, path, mime: 'image/png' })
          saved.push({ index, key, url: imageUrl(key), path })
        }
        record.images = saved
        delete record.progress
        save()
        return record
      }
      if (job.status === 'failed' || job.status === 'cancelled') {
        record.status = job.status
        record.error = job.error?.message ?? job.error?.code ?? job.status
        delete record.progress
        return record
      }
      await new Promise(resolve => setTimeout(resolve, POLL_MS))
    }
    record.status = 'failed'
    record.error = 'timeout waiting for the job'
    return record
  }

  const submit = async (sessionId, who, overrides) => {
    const entry = stateOf(sessionId)
    const draft = { ...entry.draft, ...overrides }
    // 工具可以直接给一个图片路径做这一次的参考图，不进草稿
    let refBytes
    if (typeof overrides.refImagePath === 'string' && overrides.refImagePath !== '') {
      refBytes = await readFile(overrides.refImagePath)
    }
    delete draft.refImagePath
    if (typeof draft.prompt !== 'string' || draft.prompt.trim() === '') {
      throw new Error('prompt is empty')
    }
    if (draft.mode === 'edit' && !draft.refImage) {
      throw new Error('编辑模式需要一张参考图')
    }
    const body = {
      prompt: draft.prompt,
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
    // 参考图存在磁盘上，提交时才读并转 base64：状态文件里只留一个相对路径。
    // 模式决定发不发参考图：生成模式下草稿里可能还留着上一次的参考图，
    // 那是给编辑模式备用的，不能带进文生图。
    if (refBytes !== undefined) {
      body.ref_images = [refBytes.toString('base64')]
    } else if (draft.mode === 'edit' && draft.refImage) {
      const bytes = await readFile(join(outputDir, draft.refImage))
      body.ref_images = [bytes.toString('base64')]
    }
    const accepted = await call('/sdcpp/v1/img_gen', { method: 'POST', body: JSON.stringify(body) })
    const id = accepted.id ?? accepted.job_id ?? accepted.jobId
    if (typeof id !== 'string') throw new Error('sd-server returned no job id')
    const record = {
      id,
      who,
      status: 'queued',
      prompt: draft.prompt,
      params: { width: draft.width, height: draft.height, steps: draft.steps, cfg: draft.cfg, seed: draft.seed, batch: draft.batch },
      createdAt: Date.now(),
      images: [],
      error: undefined,
      seconds: undefined,
    }
    entry.jobs.unshift(record)
    if (entry.jobs.length > MAX_JOBS) entry.jobs.length = MAX_JOBS
    return track(sessionId, record)
  }

  const merge = (sessionId, patch, by = 'human') => {
    const entry = stateOf(sessionId)
    const next = { ...entry.draft }
    for (const field of Object.keys(DEFAULT_DRAFT)) {
      if (patch[field] === undefined || patch[field] === null) continue
      if (field === 'prompt' || field === 'negativePrompt' || field === 'refImage' || field === 'mode') {
        next[field] = String(patch[field])
      }
      else next[field] = Number(patch[field])
    }
    // 不变式：生成模式下草稿里不留参考图。切回编辑时面板会自动代入当前帧，
    // 所以清掉不会丢东西；留着反而会让「生成」和「编辑」两种状态混在一起。
    if (next.mode === 'generate') next.refImage = ''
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
  route('/api/qwenImage.useAsRef', ['POST'], async ({ url, body }) => {
    const sessionId = sessionFrom(url)
    const key = String(body?.key ?? '')
    const hit = images.get(key)
    if (hit == null) throw new Error('这张图不在内存里，可能已经重启过服务')
    const name = createHash('sha1').update(hit.buffer).digest('hex').slice(0, 16)
    await mkdir(join(outputDir, 'refs'), { recursive: true })
    await writeFile(join(outputDir, 'refs', `${name}.png`), hit.buffer)
    // 原来的提示词描述的是已经存在的画面；编辑需要的是「改成什么」，所以清空。
    const draft = merge(sessionId, { mode: 'edit', refImage: `refs/${name}.png`, prompt: '' }, 'human')
    return { draft }
  })

  route('/api/qwenImage.ref', ['POST', 'DELETE'], async ({ url, body }) => {
    const sessionId = sessionFrom(url)
    if (body?.clear === true) {
      const draft = merge(sessionId, { refImage: '' }, 'human')
      return { draft }
    }
    const dataUrl = String(body?.dataUrl ?? '')
    const match = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl)
    if (match == null) throw new Error('只接受 png / jpeg / webp 的 data URL')
    const bytes = Buffer.from(match[2], 'base64')
    if (bytes.length > 12 * 1024 * 1024) throw new Error('参考图不能超过 12 MB')
    const ext = match[1] === 'jpeg' ? 'jpg' : match[1]
    const name = createHash('sha1').update(bytes).digest('hex').slice(0, 16)
    await mkdir(join(outputDir, 'refs'), { recursive: true })
    await writeFile(join(outputDir, 'refs', `${name}.${ext}`), bytes)
    const draft = merge(sessionId, { refImage: `refs/${name}.${ext}` }, 'human')
    return { draft }
  })

  // 面板要显示缩略图，重新打开时也得能取回来
  route('/api/qwenImage.refData', ['GET'], async ({ url }) => {
    const draft = sessions.get(sessionFrom(url))?.draft ?? {}
    if (!draft.refImage) return { found: false }
    try {
      const bytes = await readFile(join(outputDir, draft.refImage))
      const ext = draft.refImage.split('.').pop()
      return { found: true, mime: ext === 'jpg' ? 'image/jpeg' : `image/${ext}`,
        b64: bytes.toString('base64') }
    } catch {
      return { found: false }
    }
  })

  route('/api/qwenImage.state', ['GET'], ({ url }) => view(sessionFrom(url)))
  route('/api/qwenImage.draft', ['POST'], ({ url, body }) => {
    const draft = merge(sessionFrom(url), body?.patch ?? body ?? {}, 'human')
    return { draft }
  })
  route('/api/qwenImage.generate', ['POST'], async ({ url, body }) => {
    const record = await submit(sessionFrom(url), 'human', body?.overrides ?? {})
    return { job: describe(record), state: view(sessionFrom(url)) }
  })
  // 「改写」需要会话控制器；没有它的 profile 里不注册这条路，插件的其它部分照常工作。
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
  route('/api/qwenImage.job', ['GET'], async ({ url }) => {
    const sessionId = sessionFrom(url)
    const entry = stateOf(sessionId)
    const record = entry.jobs.find(job => job.id === url.searchParams.get('id'))
    return record === undefined ? { job: null } : { job: describe(record) }
  })

  // 图片走 JSON + base64：二进制响应要穿过连接层，实测不可靠；JSON 是已验证的通道。
  route('/api/qwenImage.imageData', ['GET'], async ({ url }) => {
    const key = url.searchParams.get('key') ?? ''
    const hit = await imageEntry(key)
    if (hit === undefined) throw new Error(`image ${key} is no longer available`)
    return { key, mime: hit.mime, b64: hit.buffer.toString('base64') }
  })


  // ---------------------------------------------------------------- tools

  const describeToolResult = record => {
    const value = {
      status: record.status,
      paths: (record.images ?? []).map(image => image.path),
      urls: (record.images ?? []).map(image => image.url),
      params: record.params,
    }
    // 可选字段为 null 会被 output.schema（type: string / number）判为非法，缺省即省略。
    if (typeof record.seconds === 'number') value.seconds = record.seconds
    if (typeof record.error === 'string') value.error = record.error
    return value
  }

  const resultSchema = {
    type: 'object',
    additionalProperties: false,
    properties: {
      status: { type: 'string' },
      seconds: { type: 'number' },
      paths: { type: 'array', items: { type: 'string' } },
      urls: { type: 'array', items: { type: 'string' } },
      params: { type: 'object', additionalProperties: true },
      error: { type: 'string' },
    },
    required: ['status', 'paths', 'urls', 'params'],
  }

  const renderResult = (args, value) => {
    const lines = [`image ${value.status}${value.seconds != null ? ` in ${value.seconds}s` : ''}`]
    for (const path of value.paths) lines.push(`saved: ${path}`)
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

  ctx.tools.register({
    name: 'image_generate',
    description:
      'Generate an image with the local Qwen-Image 2.1 model using the session draft, optionally overriding fields for this call only. '
      + 'Requires a running sd-server (stable-diffusion.cpp) at the configured serverUrl; the plugin does not load models itself. '
      + 'Pass refImagePath to edit an existing image instead of generating from scratch. '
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
        refImagePath: { type: 'string', description: 'Local path to an image to edit; overrides the draft reference image for this call only.' },
      },
    },
    output: { schema: resultSchema, render: renderResult },
    async execute(args, exec) {
      const sessionId = sessionOf(exec)
      const record = await submit(sessionId, 'ai', args ?? {})
      return describeToolResult(record)
    },
  })

  ctx.tools.register({
    name: 'image_set_params',
    description:
      'Change the shared image draft. The human sees every change in the workbench panel, and their next Generate click uses it. '
      + 'The draft has two modes: generate (text to image) and edit (reference image plus an instruction). '
      + 'Only the draft changes; rendering needs a running sd-server.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        ...numericOrString,
        mode: { type: 'string', enum: ['generate', 'edit'], description: 'Switch the shared draft between generation and reference-image editing.' },
        refImagePath: { type: 'string', description: 'Attach a local image as the shared draft reference image (switches the draft to edit mode).' },
      },
    },
    output: {
      schema: { type: 'object', additionalProperties: true },
      render: (args, value) => [{ type: 'text', text: `draft: ${JSON.stringify(value)}` }],
    },
    async execute(args, exec) {
      const patch = { ...(args ?? {}) }
      // 参考图存进 outputDir/refs，草稿里只留相对路径，和面板上传走同一条规则。
      if (typeof patch.refImagePath === 'string' && patch.refImagePath !== '') {
        const bytes = await readFile(patch.refImagePath)
        const ext = patch.refImagePath.split('.').pop().toLowerCase()
        const name = createHash('sha1').update(bytes).digest('hex').slice(0, 16)
        await mkdir(join(outputDir, 'refs'), { recursive: true })
        await writeFile(join(outputDir, 'refs', `${name}.${ext}`), bytes)
        patch.refImage = `refs/${name}.${ext}`
        patch.mode = 'edit'
      }
      delete patch.refImagePath
      return merge(sessionOf(exec), patch, 'ai')
    },
  })

  ctx.tools.register({
    name: 'image_history',
    description:
      'Read the shared image workbench state: the current draft and recent jobs, including the ones the human started from the panel. '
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
          jobs: { type: 'array', items: { type: 'object', additionalProperties: true } },
        },
        required: ['draft', 'jobs'],
      },
      render: (args, value) => [{
        type: 'text',
        text: `draft ${JSON.stringify(value.draft)}\n` + value.jobs
          .map(job => `${job.who} ${job.status} ${(job.prompt ?? '').slice(0, 60)} ${(job.images ?? []).map(i => i.path).join(',')}`)
          .join('\n'),
      }],
    },
    async execute(args, exec) {
      return view(sessionOf(exec))
    },
  })
}
