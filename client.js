window.__ModuleLoader__.load({
  id: '@yinguobing/dsh-image-gen',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const TAB_ID = 'dsh-qwen-image/tab'
    const TAB_KIND = 'qwenImage'
    const API = 'api/'

    // 官方 2K 推荐尺寸；其它档位按比例缩放，再对齐到 16 的倍数。
    const RATIOS = [
      ['1:1', 2048, 2048],
      ['3:2', 2528, 1696],
      ['2:3', 1696, 2528],
      ['16:9', 2752, 1536],
      ['9:16', 1536, 2752],
    ]
    const SCALES = [[0.5, '1K'], [0.75, '1.5K'], [1, '2K']]
    const STEPS = [4, 6, 8, 10, 12, 16, 20]
    const BATCH = [1, 2, 3, 4]

    const snap16 = value => Math.max(512, Math.round(value / 16) * 16)
    const sizeFor = (ratio, scale) => {
      const row = RATIOS.find(item => item[0] === ratio) ?? RATIOS[0]
      return [snap16(row[1] * scale), snap16(row[2] * scale)]
    }
    const ratioOf = (width, height) => {
      if (!width || !height) return '1:1'
      const target = width / height
      let best = RATIOS[0][0]
      let bestGap = Infinity
      for (const [id, w, h] of RATIOS) {
        const gap = Math.abs(target - w / h)
        if (gap < bestGap) { bestGap = gap; best = id }
      }
      return best
    }
    const scaleOf = (width, height) => {
      const ratio = ratioOf(width, height)
      let best = SCALES[0][0]
      let bestGap = Infinity
      for (const [scale] of SCALES) {
        const [w, h] = sizeFor(ratio, scale)
        const gap = Math.abs(w - (width ?? 0)) + Math.abs(h - (height ?? 0))
        if (gap < bestGap) { bestGap = gap; best = scale }
      }
      return best
    }

    const STARTERS = [
      '一只铜壶放在窗台上，晨光斜射，浅景深，胶片颗粒',
      '雨夜便利店的收银员，霓虹反光，85mm 人像，低饱和',
      '广州老城骑楼下的馄饨档口，清晨雾气，纪实摄影',
    ]

    const STAGE = {
      queued: '排队', waiting: '等待', preparing: '准备', conditioning: '读词',
      sampling: '显影', vae_encode: '编码', vae_decode: '定影', encoding: '存帧',
      upscaling: '放大', adetailer: '修脸', audio_decode: '音频',
    }

    const who = job => (job?.who === 'ai' ? 'AI' : '你')

    // 服务端给的是当前这一遍采样的进度；批量出图会有多遍，
    // 直接用它当进度会每换一张就归零，所以按遍数折算整体。
    const jobPct = job => {
      const progress = job?.progress
      if (progress?.completed == null || !progress?.total) return null
      const batch = Math.max(1, job?.params?.batch ?? 1)
      const pass = Math.max(0, (progress.pass ?? 1) - 1)
      const overall = (pass + progress.completed / progress.total) / batch
      return Math.max(0, Math.min(100, Math.round(overall * 100)))
    }

    const call = async (path, init) => {
      const response = await fetch(`${API}${path}`, {
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        ...init,
      })
      const payload = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(payload.error ?? `HTTP ${response.status}`)
      return payload
    }

    const blobCache = new Map()

    /** 参考图按草稿里的相对路径取一次，转成 blob URL 缓存。 */
    function useRefSrc(path, sessionId) {
      const [src, setSrc] = React.useState(null)
      React.useEffect(() => {
        if (!path) { setSrc(null); return undefined }
        const key = `ref:${path}`
        const cached = blobCache.get(key)
        if (cached !== undefined) { setSrc(cached); return undefined }
        let alive = true
        void (async () => {
          try {
            const payload = await call(`qwenImage.refData?session=${encodeURIComponent(sessionId)}`)
            if (!payload.found) return
            const binary = atob(payload.b64)
            const bytes = new Uint8Array(binary.length)
            for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
            const url = URL.createObjectURL(new Blob([bytes], { type: payload.mime }))
            blobCache.set(key, url)
            if (alive) setSrc(url)
          } catch {
            if (alive) setSrc(null)
          }
        })()
        return () => { alive = false }
      }, [path, sessionId])
      return src
    }

    function useImageSrc(key) {
      const [src, setSrc] = React.useState(() => blobCache.get(key) ?? null)
      React.useEffect(() => {
        if (key == null) return undefined
        const cached = blobCache.get(key)
        if (cached !== undefined) { setSrc(cached); return undefined }
        let alive = true
        void (async () => {
          try {
            const payload = await call(`qwenImage.imageData?key=${encodeURIComponent(key)}`)
            const binary = atob(payload.b64)
            const bytes = new Uint8Array(binary.length)
            for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
            const url = URL.createObjectURL(new Blob([bytes], { type: payload.mime ?? 'image/png' }))
            blobCache.set(key, url)
            if (alive) setSrc(url)
          } catch {
            if (alive) setSrc(null)
          }
        })()
        return () => { alive = false }
      }, [key])
      return src
    }

    /* 颜色全部映射到宿主 token（见 design/NOTES.md §4）。
       --qt-matte 用 color-mix 把纸压暗一档：宿主深色下 layer-2 比 layer-1 更亮，
       直接接会把"台面"做成凸的。 */
    const CSS = `
      .qt-host {
        box-sizing:border-box;
        container-type:inline-size; height:100%; min-height:0; overflow:hidden;

        --qt-paper: var(--dsw-alias-bg-layer-1, #171a18);
        --qt-matte: color-mix(in srgb, var(--qt-paper) 93%, #000);
        --qt-ink: var(--dsw-alias-label-primary, #e9ece5);
        --qt-ink2: var(--dsw-alias-label-secondary, #c3cac2);
        --qt-muted: var(--dsw-alias-label-tertiary, #8c968e);
        --qt-hairline: var(--dsw-alias-border-l2, rgba(127,127,127,.24));
        --qt-rule: var(--dsw-alias-border-l1, rgba(127,127,127,.12));
        --qt-wash: var(--dsw-alias-interactive-bg-hover, rgba(127,127,127,.1));
        --qt-chip: color-mix(in srgb, var(--qt-paper) 86%, transparent);
        /* 唯一自定色：暗房安全灯橄榄。与墨混合，深浅两套主题自动取得可读对比 */
        --qt-eye: color-mix(in srgb, #aeb968 58%, var(--qt-ink));
        --qt-alarm: var(--dsw-alias-state-error-primary, #c77255);
        --qt-f-kai: "LXGW WenKai", "霞鹜文楷", "AR PL UMing CN", serif;
        --qt-f-hei: "HarmonyOS Sans SC", "Microsoft YaHei UI", "Noto Sans CJK SC", "Droid Sans Fallback", system-ui, sans-serif;
      }
      .qt-panel {
        height:100%; display:grid; --qt-fr:72px;
        grid-template-columns:minmax(0,1fr);
        grid-template-rows:32px minmax(0,1fr);
        grid-template-areas:"head" "main";
        background:var(--qt-paper); color:var(--qt-ink);
        font:12px/1.5 var(--qt-f-hei);
      }
      .qt-panel *, .qt-panel *::before, .qt-panel *::after { box-sizing:border-box; }
      @container (max-width:760px) { .qt-panel { --qt-fr:64px } }
      @container (max-width:520px) { .qt-panel { --qt-fr:56px } }
      .qt-panel[data-empty="1"] { grid-template-columns:minmax(0,1fr); grid-template-areas:"head" "main"; }
      .qt-panel :where(button,input,textarea):focus-visible { outline:2px solid var(--qt-ink); outline-offset:1px; }

      /* ── 台口：面板自己的第一行。没有名字，只有状态 ──────── */
      .qt-head {
        grid-area:head; position:relative; display:flex; align-items:stretch;
        border-bottom:1px solid var(--qt-hairline); background:var(--qt-paper); min-width:0;
      }
      .qt-hbar { flex:1 1 auto; min-width:0; display:flex; align-items:center; gap:8px; padding:0 16px }
      .qt-hstate { font:400 11.5px/1 var(--qt-f-hei); color:var(--qt-ink); white-space:nowrap }
      .qt-swbtn {
        height:22px; margin-left:auto; padding:0 2px; border:0; background:transparent;
        color:var(--qt-ink2); font:400 11px/1 var(--qt-f-hei); cursor:pointer; white-space:nowrap; flex:0 0 auto;
        text-decoration:underline; text-underline-offset:4px; text-decoration-thickness:1px;
        text-decoration-color:transparent;
      }
      .qt-swbtn:hover:not([disabled]) { color:var(--qt-ink); text-decoration-color:currentColor }
      .qt-swbtn[disabled] { color:var(--qt-muted); cursor:default }
      .qt-swbtn[data-em="1"] { height:24px; padding:0 10px; border:1px solid var(--qt-hairline); color:var(--qt-ink); text-decoration:none }
      .qt-swbtn[data-em="1"]:hover:not([disabled]) { border-color:var(--qt-muted) }
      .qt-hhint { font:300 10.5px/1 var(--qt-f-hei); color:var(--qt-muted); white-space:nowrap; overflow:hidden; text-overflow:ellipsis }
      .qt-hsub {
        font:300 10.5px/1 var(--qt-f-hei); color:var(--qt-muted); white-space:nowrap;
        overflow:hidden; text-overflow:ellipsis; max-width:14em;
      }
      @container (max-width:760px) { .qt-hsub { display:none } }
      @container (max-width:520px) { .qt-hhint { display:none } }

      /* ── 卷 ─────────────────────────────────────────────── */
      /* 条带：接在题跋下方，与前文同一块台面，底线是整块台面的下边界 */
      .qt-roll {
        flex:0 0 auto; min-width:0; overflow-x:auto; overflow-y:hidden;
        display:flex; align-items:center; gap:2px;
        padding:0 12px 12px;
        border-bottom:1px solid var(--qt-hairline);
      }
      .qt-roll::-webkit-scrollbar { height:6px }
      .qt-roll::-webkit-scrollbar-thumb { background:var(--qt-hairline) }
      .qt-roll::-webkit-scrollbar-track { background:transparent }
      .qt-frame {
        position:relative; display:block; flex:0 0 auto;
        width:var(--qt-fr); height:var(--qt-fr);
        padding:0; border:0; background:var(--qt-matte); cursor:pointer; overflow:hidden;
      }
      .qt-frame img { width:100%; height:100%; object-fit:cover; display:block; opacity:.5; transition:opacity .18s ease }
      .qt-frame:hover img, .qt-frame[data-on="1"] img { opacity:1 }
      /* 选中用内描边，不用横线：横线会和条带下方的滚动条混淆 */
      .qt-frame[data-on="1"]::after {
        content:''; position:absolute; inset:0; pointer-events:none;
        box-shadow:inset 0 0 0 2px var(--qt-ink);
      }
      .qt-no {
        position:absolute; right:4px; bottom:4px; z-index:2; min-width:15px; height:15px;
        display:flex; align-items:center; justify-content:center; padding:0 2px;
        background:var(--qt-chip); color:var(--qt-muted);
        font:400 9px/1 var(--qt-f-hei); font-variant-numeric:tabular-nums;
      }
      .qt-seal {
        display:inline-flex; align-items:center; justify-content:center;
        width:19px; height:19px; flex:0 0 auto;
        border:1px solid var(--qt-hairline); color:var(--qt-muted); background:transparent;
        font:500 10.5px/1 var(--qt-f-hei); letter-spacing:0;
      }
      .qt-seal[data-on="1"] { background:var(--qt-ink); border-color:var(--qt-ink); color:var(--qt-paper) }
      .qt-roll .qt-seal {
        position:absolute; left:4px; bottom:4px; z-index:2; width:15px; height:15px;
        font-size:9px; background:var(--qt-ink); border-color:var(--qt-ink); color:var(--qt-paper);
        box-shadow:0 0 0 2px var(--qt-chip);
      }
      .qt-frame[data-who="ai"] > .qt-seal { background:var(--qt-chip); color:var(--qt-ink); border-color:var(--qt-ink) }
      @container (max-width:360px) { .qt-roll .qt-seal, .qt-roll .qt-no { display:none } }

      .qt-pending {
        position:relative; display:flex; flex-direction:column; align-items:center; justify-content:center;
        gap:4px; flex:0 0 auto; width:var(--qt-fr); height:var(--qt-fr);
        background:var(--qt-matte); overflow:hidden;
      }
      .qt-pending span { font:400 9.5px/1.3 var(--qt-f-kai); color:var(--qt-muted) }
      .qt-pending::after {
        content:''; position:absolute; left:0; bottom:0; height:2px; width:var(--qt-p,40%); background:var(--qt-eye);
      }

      /* ── 主区 ───────────────────────────────────────────── */
      .qt-main {
        grid-area:main; min-width:0; min-height:0; display:flex; flex-direction:column;
        padding:16px 16px 0;
      }
      /* 图与题跋是同一组，宽度变化时一起移动 */
      .qt-left { flex:1 1 auto; min-height:0; min-width:0; display:flex; flex-direction:column }
      /* 图与题跋在剩余空间里居中；条带不参与居中，贴在这一列的最底部 */
      .qt-figure {
        flex:1 1 auto; min-height:0; display:flex; flex-direction:column; justify-content:center;
      }
      .qt-stage {
        position:relative; flex:1 1 auto; min-height:0; display:flex; align-items:center; justify-content:center;
        padding:12px; overflow:hidden;
      }
      /* 有图时舞台按图片比例收紧，题跋紧跟其后；高度不够则高度优先，
         多余宽度变成左右留白——纵向永不出现空档。 */
      .qt-stage[data-shot="1"] {
        flex:0 1 auto; width:100%; aspect-ratio:var(--qt-ar, 1); max-height:100%;
      }
      .qt-stage[data-shot="1"] > img { width:100%; height:100%; object-fit:contain }
      .qt-stage img { max-width:100%; max-height:100%; display:block; cursor:zoom-in; box-shadow:0 0 0 1px var(--qt-hairline) }
      .qt-develop { display:flex; flex-direction:column; align-items:center; gap:12px; text-align:center }
      .qt-develop .qt-word { font:400 15px/1.3 var(--qt-f-kai); color:var(--qt-muted) }
      /* 光圈环：刻线定刻度，弧线表进度 */
      .qt-ring { position:relative; width:88px; height:88px; flex:0 0 auto }
      .qt-ring svg { display:block; width:100%; height:100% }
      .qt-ring .qt-ticks { stroke:var(--qt-hairline); stroke-width:2 }
      .qt-ring .qt-arc { stroke:var(--qt-eye); stroke-width:2; transition:stroke-dashoffset .45s linear }
      .qt-ring .qt-pct {
        position:absolute; inset:0; display:flex; align-items:center; justify-content:center;
        font:500 13px/1 var(--qt-f-hei); color:var(--qt-ink); font-variant-numeric:tabular-nums;
      }
      @media (prefers-reduced-motion: reduce) { .qt-ring .qt-arc { transition:none !important } }

      .qt-empty { width:100%; max-width:400px; display:flex; flex-direction:column }
      .qt-empty .qt-lead { margin:0 0 12px; font:400 15px/1.8 var(--qt-f-kai); color:var(--qt-ink) }
      .qt-starter {
        text-align:left; border:0; border-top:1px solid var(--qt-hairline); background:transparent;
        padding:9px 2px; font:400 13px/1.75 var(--qt-f-kai); color:var(--qt-ink2); cursor:pointer;
      }
      .qt-starter:last-of-type { border-bottom:1px solid var(--qt-hairline) }
      .qt-starter:hover { color:var(--qt-ink); text-decoration:underline; text-underline-offset:5px; text-decoration-thickness:1px }
      .qt-off { display:flex; flex-direction:column; align-items:center; gap:6px; text-align:center; margin-bottom:22px }
      .qt-off .qt-big { font:400 18px/1.5 var(--qt-f-kai); color:var(--qt-ink) }
      .qt-off .qt-sub { font:400 11.5px/1.6 var(--qt-f-hei); color:var(--qt-muted) }

      /* ── 题跋 ───────────────────────────────────────────── */
      /* 题跋跟随自己的容器（.qt-main）铺满，不与图片宽度绑定。
         文字左对齐，换行由容器宽度决定。 */
      .qt-colophon {
        flex:0 0 auto; width:100%; padding:12px 12px 14px;
      }
      .qt-meta { display:flex; align-items:flex-end; gap:14px; margin-top:10px; min-width:0 }
      .qt-meta .qt-record { flex:1 1 auto }
      .qt-verse {
        margin:0; color:var(--qt-ink);
        font:400 16px/1.85 var(--qt-f-kai);
        /* 只在长串无法断开时兜底，不做任意断行 */
        overflow-wrap:break-word;
        /* pretty 只在能避免孤行时调整断点，不会为了等长而把每行压短；
           注意不要用 balance —— 它追求各行等长，会主动增加行数、缩窄每行。 */
        text-wrap:pretty;
        display:-webkit-box; -webkit-line-clamp:4; -webkit-box-orient:vertical; overflow:hidden;
      }
      .qt-seals { display:flex; gap:5px; flex:0 0 auto }
      .qt-record { display:flex; flex-wrap:wrap; column-gap:13px; row-gap:2px; align-items:baseline; min-width:0 }
      .qt-idx { font:400 10.5px/1.5 var(--qt-f-hei); color:var(--qt-muted); margin-right:2px; font-variant-numeric:tabular-nums }
      .qt-pair { display:inline-flex; align-items:baseline; gap:4px; white-space:nowrap }
      .qt-pair i { font:300 10.5px/1.5 var(--qt-f-hei); font-style:normal; color:var(--qt-muted) }
      .qt-pair b {
        font:500 11.5px/1.5 var(--qt-f-hei); color:var(--qt-ink2);
        font-variant-numeric:tabular-nums; font-feature-settings:"tnum" 1;
      }

      /* ── 稿 ─────────────────────────────────────────────── */
      /* 控制台高度不收缩：空间不够时让图区让位，参数和「生成」始终完整可见 */
      .qt-work { flex:0 0 auto; padding:11px 0 16px }
      .qt-work[data-off="1"] .qt-console { opacity:.55 }
      .qt-draft { display:flex; align-items:center; gap:7px; margin-bottom:9px; font:300 10.5px/1.4 var(--qt-f-hei); color:var(--qt-muted) }
      .qt-draft .qt-note { display:inline-flex; align-items:center; gap:5px; font:400 12px/1 var(--qt-f-kai); color:var(--qt-ink2) }
      .qt-mini {
        position:relative; display:inline-flex; align-items:center; justify-content:center;
        width:20px; height:20px; padding:0; border:0; background:transparent;
        color:var(--qt-muted); cursor:pointer;
      }
      .qt-mini svg { display:block }
      /* 模式开关：两个词，选中者墨色 + 底线 */
      .qt-modes { display:flex; gap:16px; margin-bottom:10px; border-bottom:1px solid var(--qt-rule) }
      .qt-mode {
        position:relative; border:0; background:transparent; padding:0 0 8px; cursor:pointer;
        font:400 12.5px/1 var(--qt-f-hei); color:var(--qt-muted);
      }
      .qt-mode[data-on="1"] { color:var(--qt-ink) }
      .qt-mode[data-on="1"]::after {
        content:''; position:absolute; left:0; right:0; bottom:-1px; height:2px; background:var(--qt-ink);
      }
      /* 参考图槽：编辑模式的第一个对象，不是提示词的附属 */
      .qt-refrow { display:flex; align-items:center; gap:11px; margin-bottom:11px }
      .qt-refwell {
        position:relative; width:56px; height:56px; flex:0 0 auto; cursor:pointer;
        display:flex; align-items:center; justify-content:center;
        border:1px solid var(--qt-hairline); background:var(--qt-matte); overflow:hidden;
      }
      .qt-refwell:hover { border-color:var(--qt-muted) }
      .qt-refwell img { width:100%; height:100%; object-fit:cover; display:block }
      .qt-refwell .qt-plus { font:300 20px/1 var(--qt-f-hei); color:var(--qt-muted) }
      .qt-refacts { display:flex; flex-direction:column; gap:7px; min-width:0 }
      .qt-refacts > span { font:300 11px/1.4 var(--qt-f-hei); color:var(--qt-muted) }
      .qt-mini-text {
        align-self:flex-start; border:0; background:transparent; padding:0; cursor:pointer;
        font:400 11px/1 var(--qt-f-hei); color:var(--qt-muted);
      }
      .qt-mini-text:hover { color:var(--qt-ink); text-decoration:underline; text-underline-offset:3px }
      .qt-mini:hover:not([disabled]) { color:var(--qt-ink) }
      .qt-mini[disabled] { opacity:.4; cursor:default }
      .qt-mini[data-done="1"] { color:var(--qt-eye); opacity:1 }
      /* 悬浮提示：压在提示词区域上方，不占版面 */
      .qt-mini::after {
        content:attr(data-tip);
        position:absolute; right:0; bottom:calc(100% + 7px);
        padding:4px 8px; background:var(--qt-ink); color:var(--qt-paper);
        font:400 10.5px/1.3 var(--qt-f-hei); white-space:nowrap;
        opacity:0; pointer-events:none; transition:opacity .12s ease; z-index:30;
      }
      .qt-mini:hover::after, .qt-mini:focus-visible::after { opacity:1 }
      .qt-promptwrap { border-bottom:1px solid var(--qt-hairline) }
      .qt-prompt {
        display:block; width:100%; resize:none; border:0; background:transparent; outline:none;
        padding:2px 2px 8px; min-height:56px; max-height:360px; color:var(--qt-ink);
        font:400 14.5px/1.9 var(--qt-f-kai);
      }
      .qt-prompt::placeholder { color:var(--qt-muted); opacity:.85 }
      .qt-rows { display:grid; margin-top:6px }
      .qt-row {
        display:grid; grid-template-columns:34px minmax(0,1fr); align-items:center; gap:8px;
        padding:8px 0; border-top:1px solid var(--qt-rule); min-width:0;
      }
      .qt-rows .qt-row:first-child { border-top:0 }
      .qt-row > .qt-k { font:300 11px/1.4 var(--qt-f-hei); color:var(--qt-muted); white-space:nowrap }
      .qt-ctl { display:flex; align-items:center; gap:6px; flex-wrap:wrap; min-width:0 }
      .qt-seg { display:flex; gap:3px; flex-wrap:wrap }
      .qt-chipbtn {
        height:28px; min-width:28px; padding:0 9px; border:1px solid var(--qt-hairline);
        background:transparent; color:var(--qt-ink); font:400 11px/1 var(--qt-f-hei);
        cursor:pointer; font-variant-numeric:tabular-nums;
      }
      .qt-chipbtn:hover { border-color:var(--qt-muted) }
      .qt-chipbtn[aria-pressed="true"] { background:var(--qt-ink); border-color:var(--qt-ink); color:var(--qt-paper); font-weight:500 }
      .qt-note { font:300 10.5px/1 var(--qt-f-hei); color:var(--qt-muted); margin-left:auto; white-space:nowrap; font-variant-numeric:tabular-nums }

      .qt-dd { position:relative }
      .qt-ddbtn {
        height:28px; min-width:68px; padding:0 9px; border:1px solid var(--qt-hairline);
        background:transparent; color:var(--qt-ink); font:400 11px/1 var(--qt-f-hei);
        cursor:pointer; display:inline-flex; align-items:center; justify-content:space-between;
        gap:8px; font-variant-numeric:tabular-nums;
      }
      .qt-ddbtn:hover { border-color:var(--qt-muted) }
      .qt-ddbtn[aria-expanded="true"] { border-color:var(--qt-ink) }
      .qt-ddbtn i { font-style:normal; font-size:7px; color:var(--qt-muted); line-height:1 }
      .qt-ddmenu {
        position:absolute; left:0; bottom:calc(100% + 5px); z-index:30; min-width:max(100%,88px);
        display:flex; flex-direction:column; background:var(--qt-paper);
        border:1px solid var(--qt-ink); padding:3px; box-shadow:0 6px 18px rgba(0,0,0,.22);
      }
      .qt-dditem {
        display:flex; justify-content:space-between; gap:12px; padding:5px 8px;
        border:0; background:transparent; color:var(--qt-ink);
        font:400 11px/1 var(--qt-f-hei); cursor:pointer; text-align:left;
        font-variant-numeric:tabular-nums;
      }
      .qt-dditem:hover { background:var(--qt-wash) }
      .qt-dditem[aria-selected="true"] { background:var(--qt-ink); color:var(--qt-paper) }

      .qt-seedin {
        height:28px; width:84px; padding:0 8px; border:1px solid var(--qt-hairline);
        background:transparent; color:var(--qt-ink); font:500 11.5px/1 var(--qt-f-hei);
        font-variant-numeric:tabular-nums; -moz-appearance:textfield;
      }
      .qt-seedin::-webkit-outer-spin-button, .qt-seedin::-webkit-inner-spin-button { -webkit-appearance:none; margin:0 }
      .qt-ghost {
        height:28px; padding:0 10px; border:1px solid var(--qt-hairline); background:transparent;
        color:var(--qt-ink2); font:400 11px/1 var(--qt-f-hei); cursor:pointer; white-space:nowrap;
      }
      .qt-ghost:hover { color:var(--qt-ink); border-color:var(--qt-muted) }

      .qt-send {
        position:relative; width:100%; height:40px; margin-top:16px; border:0;
        background:var(--qt-ink); color:var(--qt-paper); font:500 12.5px/1 var(--qt-f-hei);
        cursor:pointer; display:flex; align-items:center; justify-content:center;
      }
      .qt-send .qt-hint {
        position:absolute; right:11px; top:0; bottom:0; display:flex; align-items:center;
        font:400 10px/1 var(--qt-f-hei); opacity:.5;
      }
      .qt-send[disabled] { background:transparent; color:var(--qt-muted); border:1px solid var(--qt-hairline); cursor:default }
      .qt-errline { margin:7px 0 0; font:400 11px/1.5 var(--qt-f-hei); color:var(--qt-alarm) }

      /* ── 悬停参数纸条 ───────────────────────────────────── */
      .qt-slip {
        position:fixed; z-index:60; width:min(240px, calc(100vw - 20px)); padding:9px 11px 10px;
        background:var(--qt-paper, #171a18); border:1px solid var(--qt-ink); pointer-events:none;
        isolation:isolate;
        box-shadow:0 8px 22px rgba(0,0,0,.26);
      }
      .qt-slip .qt-top { display:flex; align-items:center; justify-content:space-between; gap:8px; margin-bottom:6px }
      .qt-slip .qt-no2 { font:400 10.5px/1 var(--qt-f-hei); color:var(--qt-muted); font-variant-numeric:tabular-nums }
      .qt-slip .qt-p {
        margin:0 0 7px; font:400 12px/1.8 var(--qt-f-kai); color:var(--qt-ink);
        display:-webkit-box; -webkit-line-clamp:3; -webkit-box-orient:vertical; overflow:hidden;
      }

      /* ── 灯箱 ───────────────────────────────────────────── */
      .qt-lb {
        position:fixed; inset:0; z-index:80; background:#080a09; display:flex; flex-direction:column;
        align-items:center; justify-content:center; gap:16px; padding:26px;
      }
      .qt-lb img { max-width:min(92vw,1080px); max-height:68vh; object-fit:contain; box-shadow:0 0 0 1px rgba(255,255,255,.16) }
      .qt-lbbar { display:flex; flex-direction:column; align-items:center; gap:8px; max-width:min(92vw,720px); text-align:center }
      .qt-lb .qt-verse { color:#f2f4ee; font-size:14px; max-width:44em; -webkit-line-clamp:3 }
      .qt-lb .qt-record { justify-content:center }
      .qt-lb .qt-pair i { color:rgba(255,255,255,.42) }
      .qt-lb .qt-pair b { color:rgba(255,255,255,.82) }
      .qt-lbacts { display:flex; gap:8px }
      .qt-lbacts button {
        height:28px; padding:0 12px; border:1px solid rgba(255,255,255,.34); background:transparent;
        color:#f2f4ee; font:400 11.5px/1 var(--qt-f-hei); cursor:pointer;
      }
      .qt-lbacts button:hover { background:rgba(255,255,255,.12) }

      /* ── 宽屏与窄屏 ─────────────────────────────────────── */
      @container (min-width:760px) {
        .qt-verse { font-size:17.5px; line-height:1.8 }
        .qt-colophon { padding:16px 12px 15px }
        .qt-rows { grid-template-columns:1fr 1fr; column-gap:24px }
        .qt-rows .qt-row:nth-child(2) { border-top:0 }
      }
      @container (min-width:1040px) {
        .qt-main { flex-direction:row; gap:20px }
        .qt-work {
          flex:0 0 330px; align-self:stretch;
          padding:16px 0 0;
        }
        .qt-rows { grid-template-columns:minmax(0,1fr) }
        .qt-rows .qt-row:nth-child(2) { border-top:1px solid var(--qt-rule) }
      }
      @container (max-width:520px) {
        .qt-roll .qt-seal, .qt-roll .qt-no { width:13px; height:13px; min-width:13px; margin:3px; font-size:8px }
        .qt-chipbtn { height:24px; min-width:22px; padding:0 5px; font-size:10.5px }
        .qt-seg { gap:2px }
        .qt-ddbtn, .qt-seedin, .qt-ghost { height:24px }
        .qt-row { grid-template-columns:30px minmax(0,1fr); gap:6px }
      }
      @media (prefers-reduced-motion: reduce) {
        .qt-panel *, .qt-panel *::before, .qt-panel *::after { animation:none !important; transition:none !important }
      }
    `

    const pairsOf = job => {
      const out = [
        ['尺寸', `${job.params?.width}×${job.params?.height}`],
        ['步数', String(job.params?.steps ?? '')],
        ['种子', String(job.params?.seed ?? '')],
        ['张数', String(job.params?.batch ?? 1)],
      ]
      if (job.seconds != null) out.push(['用时', `${job.seconds}s`])
      return out
    }

    const Record = ({ pairs, idx }) => h('div', { className: 'qt-record' },
      idx == null ? null : h('span', { className: 'qt-idx' }, `#${String(idx).padStart(2, '0')}`),
      pairs.map(([k, v]) => h('span', { className: 'qt-pair', key: k },
        h('i', null, k), h('b', null, v))))

    function Frame({ frame, on, onSelect, onHover, pct }) {
      const src = useImageSrc(frame.image?.key ?? null)
      if (frame.status !== 'completed' || src == null) {
        const shown = pct ?? 40
        return h('div', { className: 'qt-pending', style: { '--qt-p': `${shown}%` } },
          h('span', null, STAGE[frame.progress?.stage] ?? '显影中'),
          h('span', { className: 'qt-seal', 'data-on': '1', style: { position: 'static' } }, who(frame)))
      }
      return h('button', {
        type: 'button', className: 'qt-frame', 'data-on': on ? '1' : '0', 'data-who': frame.who,
        onClick: () => onSelect(frame),
        onMouseEnter: event => onHover(frame, event.currentTarget.getBoundingClientRect()),
        onMouseLeave: () => onHover(null),
        'aria-label': `第 ${frame.no} 帧，${who(frame)}`,
      },
        h('img', { src, alt: '', loading: 'lazy' }),
        h('span', { className: 'qt-seal' }, who(frame)),
        h('span', { className: 'qt-no' }, String(frame.no).padStart(2, '0')))
    }

    // 刻度环：12 道刻线 + 一道进度弧（SVG，不依赖动画）
    function Ring({ pct }) {
      const size = 88
      const mid = size / 2
      const radius = 36
      const circumference = 2 * Math.PI * radius
      const ratio = pct == null ? 0 : Math.max(0, Math.min(100, pct)) / 100
      const ticks = 12
      const tickLen = 5
      const tickGap = (2 * Math.PI * (radius + 8)) / ticks - tickLen
      return h('div', { className: 'qt-ring' },
        h('svg', { viewBox: `0 0 ${size} ${size}`, 'aria-hidden': 'true' },
          h('circle', {
            className: 'qt-ticks', cx: mid, cy: mid, r: radius + 8, fill: 'none',
            strokeDasharray: `${tickLen} ${tickGap}`, transform: `rotate(-90 ${mid} ${mid})`,
          }),
          h('circle', {
            className: 'qt-arc', cx: mid, cy: mid, r: radius, fill: 'none',
            strokeDasharray: circumference, strokeDashoffset: circumference * (1 - ratio),
            strokeLinecap: 'butt', transform: `rotate(-90 ${mid} ${mid})`,
          })),
        h('span', { className: 'qt-pct' }, pct == null ? '…' : `${pct}%`))
    }

    function StageImage({ frame, onZoom }) {
      const src = useImageSrc(frame.image?.key ?? null)
      const ar = frame.params?.width && frame.params?.height
        ? `${frame.params.width} / ${frame.params.height}`
        : '1'
      return h('div', { className: 'qt-stage', 'data-shot': '1', style: { '--qt-ar': ar } },
        src == null ? null : h('img', {
          src, alt: frame.prompt ?? '', title: '点击放大', onClick: () => onZoom(frame),
        }))
    }

    function Lightbox({ frame: job, onClose, onReuse, onEdit }) {
      const src = useImageSrc(job.image?.key ?? null)
      React.useEffect(() => {
        const onKey = event => { if (event.key === 'Escape') onClose() }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [onClose])
      return h('div', { className: 'qt-lb', role: 'dialog', 'aria-modal': 'true', onClick: onClose },
        src == null ? null : h('img', { src, alt: '', onClick: event => event.stopPropagation() }),
        h('div', { className: 'qt-lbbar' },
          h('p', { className: 'qt-verse' }, job.prompt ?? ''),
          h(Record, { pairs: [['作者', who(job)], ...pairsOf(job)] }),
          h('div', { className: 'qt-lbacts' },
            h('button', { type: 'button', onClick: () => onEdit(job) }, '拿这张继续改'),
            h('button', { type: 'button', onClick: () => onReuse(job) }, '用这组参数'),
            h('button', { type: 'button', onClick: onClose }, '关闭'))))
    }

    function Slip({ job, rect }) {
      if (job == null || rect == null) return null
      const flip = rect.right + 260 > window.innerWidth
      const style = {
        top: Math.max(8, Math.min(rect.top, window.innerHeight - 190)),
        left: flip ? Math.max(8, rect.left - 252) : rect.right + 8,
      }
      return h('div', { className: 'qt-slip', style },
        h('div', { className: 'qt-top' },
          h('span', { className: 'qt-no2' }, `#${String(job.no).padStart(2, '0')}`),
          h('span', { className: 'qt-seal', 'data-on': '1' }, who(job))),
        h('p', { className: 'qt-p' }, job.prompt ?? ''),
        h(Record, { pairs: pairsOf(job) }))
    }

    function Workbench({ sessionId }) {
      const [state, setState] = React.useState({ draft: {}, jobs: [], server: { status: 'stopped' } })
      const [error, setError] = React.useState(null)
      const [busy, setBusy] = React.useState(false)
      const [open, setOpen] = React.useState(null)
      const [selectedId, setSelectedId] = React.useState(null)
      const [menu, setMenu] = React.useState(false)
      const [rewriting, setRewriting] = React.useState(false)
      const pctRef = React.useRef({ id: null, max: 0 })
      // 题跋宽度跟随图片的实际渲染宽度，避免"舞台 / 图 / 题跋"三种宽度并存
      const [slip, setSlip] = React.useState(null)
      const ddRef = React.useRef(null)
      const dirty = React.useRef(false)
      const sessionRef = React.useRef(sessionId)
      sessionRef.current = sessionId
      const stateRef = React.useRef(state)
      stateRef.current = state

      const refresh = React.useCallback(async () => {
        if (sessionRef.current == null) return
        try {
          setState(await call(`qwenImage.state?session=${encodeURIComponent(sessionRef.current)}`))
        } catch (caught) {
          setError(String(caught?.message ?? caught))
        }
      }, [])

      React.useEffect(() => {
        void refresh()
        const timer = setInterval(() => {
          const { jobs = [], server = {} } = stateRef.current
          const running = jobs.some(job => job.status === 'queued' || job.status === 'generating')
          const booting = server.status === 'starting' || server.status === 'stopping'
          if (running || booting || !dirty.current) void refresh()
        }, 1000)
        return () => clearInterval(timer)
      }, [refresh])

      React.useEffect(() => {
        if (!menu) return undefined
        const onDown = event => {
          if (ddRef.current != null && !ddRef.current.contains(event.target)) setMenu(false)
        }
        const onKey = event => { if (event.key === 'Escape') setMenu(false) }
        document.addEventListener('mousedown', onDown)
        document.addEventListener('keydown', onKey)
        return () => {
          document.removeEventListener('mousedown', onDown)
          document.removeEventListener('keydown', onKey)
        }
      }, [menu])

      const draft = state.draft ?? {}
      const field = (key, fallback) => (draft[key] === undefined ? fallback : draft[key])
      const ready = state.server?.status === 'ready'
      const sState = ['ready', 'starting', 'stopping', 'error'].includes(state.server?.status)
        ? state.server.status : 'stopped'
      const running = state.jobs.find(job => job.status === 'queued' || job.status === 'generating')
      // 一个任务可能出多张图：按图片铺成帧，帧号按时间递增（新的在前）
      const framesOldest = []
      for (let i = state.jobs.length - 1; i >= 0; i -= 1) {
        const job = state.jobs[i]
        const images = job.images ?? []
        if (job.status === 'completed' && images.length > 0) {
          for (const image of images) {
            // 每张图是一个独立的帧，key 必须落到图上而不是任务上
            framesOldest.push({ ...job, image, key: image.key, no: framesOldest.length + 1 })
          }
        } else {
          framesOldest.push({ ...job, image: null, key: `${job.id}-pending`, no: framesOldest.length + 1 })
        }
      }
      const frames = framesOldest.reverse()
      const selectedJob = frames.find(item => item.key === selectedId)
      const latestDone = frames.find(item => item.status === 'completed')
      const current = selectedJob ?? latestDone ?? null
      const currentNo = current?.no ?? null

      // 出现新帧（新任务或新完成）时，选中回到最新那一帧
      const newestKey = frames[0]?.key ?? null
      const seenNewest = React.useRef(null)
      React.useEffect(() => {
        if (newestKey == null) return
        if (seenNewest.current !== newestKey) {
          seenNewest.current = newestKey
          setSelectedId(null)
        }
      }, [newestKey])
      const prompt = field('prompt', '') ?? ''
      const currentRatio = ratioOf(field('width', 1024), field('height', 1024))
      const currentScale = scaleOf(field('width', 1024), field('height', 1024))
      const [pw, ph] = sizeFor(currentRatio, currentScale)
      const edit = (state.draft?.mode ?? 'generate') === 'edit'
      const canSend = ready && !busy && running == null && prompt.trim() !== ''
        && (!edit || Boolean(state.draft?.refImage))
      const rawPct = jobPct(running)
      // 服务端在各阶段上报的口径不一致（解码阶段 pass 会归零），
      // 界面上的进度按惯例只增不减，直接对每个任务记住最大值。
      if (running != null) {
        if (pctRef.current.id !== running.id) pctRef.current = { id: running.id, max: 0 }
        if (rawPct != null) pctRef.current.max = Math.max(pctRef.current.max, rawPct)
      }
      const pct = running == null ? null : (pctRef.current.max > 0 ? pctRef.current.max : rawPct)

      const rollRef = React.useRef(null)
      React.useEffect(() => {
        const el = rollRef.current
        if (el == null) return undefined
        const onWheel = event => {
          if (event.deltaY === 0) return
          if (el.scrollWidth <= el.clientWidth) return
          el.scrollLeft += event.deltaY
          event.preventDefault()
        }
        el.addEventListener('wheel', onWheel, { passive: false })
        return () => el.removeEventListener('wheel', onWheel)
      }, [frames.length])

      const promptRef = React.useRef(null)
      React.useEffect(() => {
        const el = promptRef.current
        if (el == null) return
        el.style.height = 'auto'
        el.style.height = `${Math.min(el.scrollHeight, 360)}px`
      }, [prompt])

      const push = React.useCallback(async patch => {
        dirty.current = true
        setState(previous => ({ ...previous, draft: { ...(previous.draft ?? {}), ...patch } }))
        try {
          await call(`qwenImage.draft?session=${encodeURIComponent(sessionRef.current)}`, {
            method: 'POST', body: JSON.stringify({ patch }),
          })
        } catch (caught) {
          setError(String(caught?.message ?? caught))
        } finally {
          dirty.current = false
        }
      }, [])

      const refSrc = useRefSrc(state.draft?.refImage ?? '', sessionRef.current)

      // 点「编辑」的意图几乎总是「改我正在看的这张」，所以自动带入，一次点击到位。
      const setMode = mode => {
        const key = current?.image?.key ?? null
        if (mode === 'edit' && !state.draft?.refImage && key != null) {
          void act('qwenImage.useAsRef', { key }, '转为参考图')
          return
        }
        void push(mode === 'generate' ? { mode, refImage: '' } : { mode })
      }

      const pickRef = event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file == null) return
        if (file.size > 12 * 1024 * 1024) { setError('参考图不能超过 12 MB'); return }
        const reader = new FileReader()
        reader.onload = () => {
          void act('qwenImage.ref', { dataUrl: String(reader.result) }, '添加参考图')
        }
        reader.readAsDataURL(file)
      }

      const clearRef = () => { void act('qwenImage.ref', { clear: true }, '移除参考图') }

      const askRewrite = async () => {
        if (rewriting) return
        setRewriting(true); setError(null)
        try {
          await call(`qwenImage.rewrite?session=${encodeURIComponent(sessionRef.current)}`, { method: 'POST' })
        } catch (caught) {
          setError(`交给 AI 失败：${String(caught?.message ?? caught)}`)
          setRewriting(false)
          return
        }
        // agent 改完会写回草稿，轮询发现提示词变了就复位
        const before = prompt
        const started = Date.now()
        const timer = setInterval(async () => {
          await refresh()
          if ((stateRef.current?.draft?.prompt ?? '') !== before || Date.now() - started > 90_000) {
            clearInterval(timer); setRewriting(false)
          }
        }, 1200)
      }

      const act = async (path, body, label) => {
        setBusy(true); setError(null)
        try {
          await call(`${path}?session=${encodeURIComponent(sessionRef.current)}`, {
            method: 'POST', body: JSON.stringify(body),
          })
          await refresh()
        } catch (caught) {
          setError(`${label}失败：${String(caught?.message ?? caught)}`)
        } finally {
          setBusy(false)
        }
      }

      const stageBlock = (() => {
        if (running != null) {
          return h('div', { className: 'qt-stage' },
            h('div', { className: 'qt-develop' },
              h(Ring, { pct }),
              h('span', { className: 'qt-word' }, STAGE[running.progress?.stage] ?? '显影')))
        }
        if (current == null) {
          return h('div', { className: 'qt-stage' },
            h('div', { className: 'qt-empty' },
              ready
                ? [
                  h('p', { className: 'qt-lead', key: 'lead' }, '还没有图。写一句，或者从这三个开始。'),
                  ...STARTERS.map(text => h('button', {
                    key: text, type: 'button', className: 'qt-starter',
                    onClick: () => { void push({ prompt: text }) },
                  }, text)),
                ]
                : h('div', { className: 'qt-off' },
                  h('span', { className: 'qt-big' }, '服务未启动'),
                  h('span', { className: 'qt-sub' }, '模型加载约十几秒'))))
        }
        return h(StageImage, { frame: current, onZoom: setOpen })
      })()

      return h('div', { className: 'qt-host' },
        h('style', { key: 's' }, CSS),
        h('div', {
          className: 'qt-panel',
          'data-empty': frames.length === 0 ? '1' : '0',
        },
          h('div', { className: 'qt-head' },
            h('span', { className: 'qt-hbar' },
              h('i', { className: 'qt-led', 'data-s': sState }),
              h('span', { className: 'qt-hstate' }, sState === 'ready' ? '就绪'
                : sState === 'starting' ? '启动中'
                  : sState === 'stopping' ? '停止中'
                    : sState === 'error' ? '异常' : '已停止'),
              h('span', { className: 'qt-hsub' }, 'Qwen-Image 2.1'),
              (sState === 'stopped' || sState === 'error') && frames.length > 0
                ? h('span', { className: 'qt-hhint' }, '模型加载约十几秒')
                : null,
              h('button', {
                type: 'button', className: 'qt-swbtn', 'data-em': ready ? '0' : '1',
                disabled: busy || sState === 'starting' || sState === 'stopping',
                onClick: () => {
                  void act('qwenImage.server', { action: ready ? 'stop' : 'start' }, ready ? '停止' : '启动')
                },
              }, sState === 'starting' ? '启动中…'
                : sState === 'stopping' ? '停止中…'
                  : ready ? '停止服务' : '启动服务'))),

          h('div', { className: 'qt-main' },
            h('div', { className: 'qt-left' },
              h('div', { className: 'qt-figure' },
                stageBlock,
                current == null ? null : h('div', { className: 'qt-colophon' },
                  h('p', { className: 'qt-verse' }, current.prompt ?? ''),
                  h('div', { className: 'qt-meta' },
                    h(Record, { pairs: pairsOf(current), idx: currentNo }),
                    h('div', { className: 'qt-seals' },
                      h('span', { className: 'qt-seal', 'data-on': current.who === 'human' ? '1' : '0' }, '你'),
                      h('span', { className: 'qt-seal', 'data-on': current.who === 'ai' ? '1' : '0' }, 'AI')))),
              ),
              h('div', { className: 'qt-roll', ref: rollRef },
                frames.map(frame => h(Frame, {
                  key: frame.key,
                  frame,
                  on: current?.key === frame.key,
                  pct: frame.id === running?.id ? pct : null,
                  onSelect: item => setSelectedId(item.key),
                  onHover: (item, rect) => setSlip(item == null ? null : { job: item, rect }),
                }))),
            ),

            h('div', { className: 'qt-work', 'data-off': ready ? '0' : '1' },
                h('div', { className: 'qt-console' },
                  // 生成与编辑是两种模式：编辑要一张参考图，提示词变成指令。
                  h('div', { className: 'qt-modes' },
                    ['generate', 'edit'].map(mode => h('button', {
                      type: 'button', className: 'qt-mode', key: mode,
                      'data-on': (state.draft?.mode ?? 'generate') === mode ? '1' : '0',
                      onClick: () => setMode(mode),
                    }, mode === 'generate' ? '生成' : '编辑'))),

                  edit ? h('div', { className: 'qt-refrow' },
                    h('label', { className: 'qt-refwell', 'data-tip': refSrc ? '更换参考图' : '放入一张图' },
                      refSrc == null
                        ? h('span', { className: 'qt-plus' }, '＋')
                        : h('img', { src: refSrc, alt: '参考图' }),
                      h('input', {
                        type: 'file', accept: 'image/png,image/jpeg,image/webp',
                        style: { display: 'none' }, onChange: pickRef,
                      })),
                    h('div', { className: 'qt-refacts' },
                      h('span', null, refSrc ? '参考图已就位' : '放入一张要修改的图'),
                      refSrc ? h('button', {
                        type: 'button', className: 'qt-mini-text', onClick: clearRef,
                      }, '移除') : null)) : null,

                  h('div', { className: 'qt-draft' },
                    h('button', {
                      type: 'button', className: 'qt-mini',
                      disabled: rewriting || !ready || prompt.trim() === '',
                      'data-done': rewriting ? '1' : '0',
                      'data-tip': rewriting ? '已交给 AI，等它写回' : '一键优化提示词',
                      'aria-label': '一键优化提示词',
                      onClick: () => { void askRewrite() },
                    }, h('svg', { viewBox: '0 0 16 16', width: 14, height: 14, 'aria-hidden': 'true' },
                      h('path', {
                        fill: 'currentColor',
                        d: 'M7 1.4C7.6 4.3 8.6 5.3 11.5 5.9C8.6 6.5 7.6 7.5 7 10.4C6.4 7.5 5.4 6.5 2.5 5.9C5.4 5.3 6.4 4.3 7 1.4Z',
                      }),
                      h('path', {
                        fill: 'currentColor',
                        d: 'M12.6 10.4C12.9 11.7 13.4 12.2 14.7 12.5C13.4 12.8 12.9 13.3 12.6 14.6C12.3 13.3 11.8 12.8 10.5 12.5C11.8 12.2 12.3 11.7 12.6 10.4Z',
                      }))),
                    h('span', null, edit ? '编辑指令' : '提示词'),
                    h('span', { className: 'qt-note' },
                      h('span', { className: 'qt-seal', 'data-on': '1', style: { width: 15, height: 15, fontSize: 9 } },
                        who({ who: state.promptBy ?? state.draftBy })),
                      (state.promptBy ?? state.draftBy) === 'ai' ? 'AI 改过' : '你改过')),
                  ),
                h('div', { className: 'qt-promptwrap' },
                  h('textarea', {
                    className: 'qt-prompt', ref: promptRef, rows: 2,
                    placeholder: edit ? '把这张照片改成…' : '写一句你想要的画面',
                    value: prompt,
                    onChange: event => { void push({ prompt: event.target.value }) },
                  })),
                h('div', { className: 'qt-rows' },
                  h('div', { className: 'qt-row' },
                    h('span', { className: 'qt-k' }, '比例'),
                    h('div', { className: 'qt-ctl' },
                      h('div', { className: 'qt-seg' }, RATIOS.map(([id]) => h('button', {
                        key: id, type: 'button', className: 'qt-chipbtn',
                        'aria-pressed': currentRatio === id,
                        onClick: () => {
                          const [w, hh] = sizeFor(id, currentScale)
                          void push({ width: w, height: hh })
                        },
                      }, id))))),
                  h('div', { className: 'qt-row' },
                    h('span', { className: 'qt-k' }, '尺寸'),
                    h('div', { className: 'qt-ctl' },
                      h('div', { className: 'qt-seg' }, SCALES.map(([scale, label]) => h('button', {
                        key: label, type: 'button', className: 'qt-chipbtn',
                        'aria-pressed': currentScale === scale,
                        onClick: () => {
                          const [w, hh] = sizeFor(currentRatio, scale)
                          void push({ width: w, height: hh })
                        },
                      }, label))),
                      h('span', { className: 'qt-note' }, `${pw}×${ph}`))),
                  h('div', { className: 'qt-row' },
                    h('span', { className: 'qt-k' }, '步数'),
                    h('div', { className: 'qt-ctl' },
                      h('div', { className: 'qt-dd', ref: ddRef },
                        h('button', {
                          type: 'button', className: 'qt-ddbtn', 'aria-expanded': menu ? 'true' : 'false',
                          onClick: () => setMenu(value => !value),
                        },
                          h('span', null, `${field('steps', 8)} 步`),
                          h('i', null, '▾')),
                        menu ? h('div', { className: 'qt-ddmenu' }, STEPS.map(step => h('button', {
                          key: step, type: 'button', className: 'qt-dditem',
                          'aria-selected': field('steps', 8) === step,
                          onClick: () => { void push({ steps: step }); setMenu(false) },
                        }, `${step} 步`))) : null))),
                  h('div', { className: 'qt-row' },
                    h('span', { className: 'qt-k' }, '张数'),
                    h('div', { className: 'qt-ctl' },
                      h('div', { className: 'qt-seg' }, BATCH.map(value => h('button', {
                        key: value, type: 'button', className: 'qt-chipbtn',
                        'aria-pressed': field('batch', 1) === value,
                        onClick: () => { void push({ batch: value }) },
                      }, String(value)))))),
                  h('div', { className: 'qt-row' },
                    h('span', { className: 'qt-k' }, '种子'),
                    h('div', { className: 'qt-ctl' },
                      h('input', {
                        className: 'qt-seedin', type: 'number', value: field('seed', -1),
                        onChange: event => { void push({ seed: Number(event.target.value) }) },
                      }),
                      h('button', {
                        type: 'button', className: 'qt-ghost',
                        onClick: () => { void push({ seed: Math.floor(Math.random() * 1_000_000) }) },
                      }, '换一个种子')))),
                h('button', {
                  type: 'button', className: 'qt-send', disabled: !canSend,
                  onClick: () => { void act('qwenImage.generate', { overrides: {} }, '生成') },
                },
                  running != null ? '显影中' : (edit ? '编辑' : '生成'),
                  h('span', { className: 'qt-hint' }, '⌘↵')),
                error != null ? h('p', { className: 'qt-errline' }, error) : null))),

        frames.length === 0 ? null : h(Slip, {
          job: slip?.job ?? null, rect: slip?.rect ?? null,
        }),
        open == null ? null : h(Lightbox, {
          frame: open,
          onEdit: job => { void act('qwenImage.useAsRef', { key: job.image?.key }, '转为参考图'); setOpen(null) },
          onClose: () => setOpen(null),
          onReuse: job => { void push({ prompt: job.prompt ?? '', ...(job.params ?? {}) }); setOpen(null) },
        }),
      )
    }

    return {
      inject: ['slots', 'sidebarRight', 'sidebarRightTabs'],
      apply(ctx) {
        ctx.effect(() => ctx.sidebarRightTabs.register({
          id: TAB_ID, kind: TAB_KIND, title: () => '图像生成',
          guide: [{ id: 'qwen-image', order: 120, title: () => '图像生成' }],
        }), 'qwen-image: tab type')

        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab', () => ctx.slots.register(
          { name: 'sidebar.right.pane.tab', key: TAB_ID }, Workbench,
        )), 'qwen-image: tab body')

        // 宿主的关闭按钮是绝对定位、不占宽度，四个字会被它压掉半个。
        // 自定义标题，在右端留出关闭按钮的位置，tab 就会按内容撑到装下四个字为止。
        ctx.effect(() => ctx.slots.inject('sidebar.right.pane.tab.title', () => ctx.slots.register(
          { name: 'sidebar.right.pane.tab.title', key: TAB_ID },
          () => h('span', { style: { paddingInlineEnd: '22px' } }, '图像生成'),
        )), 'qwen-image: tab title')

        ctx.effect(() => ctx.slots.inject('conversation.session.header.actions', () => ctx.slots.register(
          { name: 'conversation.session.header.actions', id: 'qwen-image.open', order: 120 },
          () => h('button', {
            type: 'button', title: '图像生成',
            style: {
              border: '1px solid rgba(127,127,127,.3)', background: 'transparent', color: 'inherit',
              borderRadius: 6, padding: '3px 8px', font: 'inherit', cursor: 'pointer',
            },
            onClick: () => ctx.sidebarRight.openTab(TAB_KIND),
          }, '图像生成'),
        )), 'qwen-image: opener')
      },
    }
  },
})
