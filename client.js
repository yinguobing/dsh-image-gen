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

    // 快捷键标签跟着平台走：Linux 上写 ⌘ 是骗人的。
    const ENTER = typeof navigator !== 'undefined' && /mac/i.test(navigator.platform ?? '') ? '⌘↵' : 'Ctrl+↵'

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
        height:100%; display:grid; grid-template-rows:32px minmax(0,1fr); min-height:0;
        background:var(--qt-paper); color:var(--qt-ink);
        font:12px/1.5 var(--qt-f-hei);
      }
      .qt-panel *, .qt-panel *::before, .qt-panel *::after { box-sizing:border-box; }
      @container (max-width:760px) { .qt-panel { --qt-fr:64px } }
      @container (max-width:520px) { .qt-panel { --qt-fr:56px } }
      .qt-panel :where(button,input,textarea):focus-visible { outline:2px solid var(--qt-ink); outline-offset:1px; }

      /* ── 台口：一条。左端永远是服务，右端随模式换动作 ────── */
      .qt-head {
        flex:0 0 auto; position:relative; display:flex; align-items:center; height:32px;
        padding:0 12px; gap:7px; min-width:0;
        border-bottom:1px solid var(--qt-hairline); background:var(--qt-paper);
      }
      /* 服务键：一枚方角小戳。它是按钮，不是标签——文字永远是动作，
         而动作本身就说明了状态（启动服务 ⇒ 没在跑；停止服务 ⇒ 在跑）。 */
      .qt-power {
        /* 上内边距 1px 是补正：这个字体的 CJK 字面在行盒里偏上约 1.2px，
           align-items:center 只把行盒居中，管不到字面。 */
        display:inline-flex; align-items:center; height:20px; padding:1px 7px 0;
        border:1px solid var(--qt-hairline); background:transparent;
        color:var(--qt-ink2); font:400 11px/1 var(--qt-f-hei);
        cursor:pointer; white-space:nowrap; flex:0 0 auto;
        transition:border-color .12s ease, color .12s ease, background .12s ease;
      }
      .qt-power[data-s="ready"]:hover:not([disabled]) {
        border-color:var(--qt-muted); color:var(--qt-ink); background:var(--qt-wash);
      }
      /* 没在跑：字更实，因为它是唯一的解封入口 */
      .qt-power:not([data-s="ready"]) { color:var(--qt-ink) }
      .qt-power:not([data-s="ready"]):hover:not([disabled]) {
        border-color:var(--qt-ink); background:var(--qt-wash);
      }
      /* 异常：只有颜色不同，骨架不变 */
      .qt-power[data-s="error"] { border-color:var(--qt-alarm); color:var(--qt-alarm) }
      /* 停不掉的（别人起的服务）：虚线边，鼠标问号 */
      .qt-power[data-owned="0"][data-s="ready"] { border-style:dashed; cursor:not-allowed }
      .qt-power[disabled] { color:var(--qt-muted); cursor:default }
      .qt-hact { margin-left:auto; display:flex; align-items:center; gap:9px; flex:0 0 auto }

      /* 门：最新一张 + 张数，点它进图库 */
      .qt-door {
        display:inline-flex; align-items:center; gap:6px; height:22px; padding:0 2px 0 0;
        border:0; background:transparent; cursor:pointer; color:var(--qt-ink2);
        font:400 11px/1 var(--qt-f-hei); white-space:nowrap;
      }
      .qt-door img, .qt-door .qt-vac {
        width:17px; height:17px; object-fit:cover; display:block;
        border:1px solid var(--qt-hairline); background:var(--qt-matte);
      }
      .qt-door:hover img, .qt-door:hover .qt-vac { border-color:var(--qt-muted) }
      .qt-door:hover b { color:var(--qt-ink) }
      .qt-door b { font:400 11px/1 var(--qt-f-hei); font-variant-numeric:tabular-nums }

      /* 台口里的文字键 / 数字 / 关闭 / 完成 / 描边键 */
      .qt-hlink {
        height:22px; padding:0 2px; border:0; background:transparent; cursor:pointer;
        color:var(--qt-ink2); font:400 11px/1 var(--qt-f-hei); white-space:nowrap;
        text-decoration:underline; text-decoration-thickness:1px;
        text-decoration-color:transparent; text-underline-offset:4px;
      }
      .qt-hlink:hover:not([disabled]) { color:var(--qt-ink); text-decoration-color:currentColor }
      .qt-hlink[disabled] { color:var(--qt-muted); cursor:default }
      .qt-hcount { font:300 10.5px/1 var(--qt-f-hei); color:var(--qt-muted); white-space:nowrap; font-variant-numeric:tabular-nums }
      .qt-hx {
        width:20px; height:20px; padding:0; border:0; background:transparent; cursor:pointer;
        color:var(--qt-muted); font:400 12px/1 var(--qt-f-hei);
      }
      .qt-hx:hover { color:var(--qt-ink) }
      .qt-hdone {
        height:24px; padding:0 10px; border:0; background:var(--qt-ink); color:var(--qt-paper);
        font:400 11px/1 var(--qt-f-hei); cursor:pointer; white-space:nowrap;
      }
      .qt-hdone:hover { opacity:.88 }
      .qt-hchip {
        height:22px; padding:0 9px; border:1px solid var(--qt-hairline); background:transparent;
        color:var(--qt-ink); font:400 11px/1 var(--qt-f-hei); cursor:pointer; white-space:nowrap;
      }
      .qt-hchip:hover { background:var(--qt-ink); border-color:var(--qt-ink); color:var(--qt-paper) }

      /* ── 主区 ───────────────────────────────────────────── */
      .qt-main {
        min-width:0; min-height:0; display:flex; flex-direction:column;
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

      .qt-starter {
        text-align:left; border:0; border-top:1px solid var(--qt-hairline); background:transparent;
        padding:9px 2px; font:400 13px/1.75 var(--qt-f-kai); color:var(--qt-ink2); cursor:pointer;
      }
      .qt-starter:last-of-type { border-bottom:1px solid var(--qt-hairline) }
      .qt-starter:hover { color:var(--qt-ink); text-decoration:underline; text-underline-offset:5px; text-decoration-thickness:1px }

      /* ── 题跋 ───────────────────────────────────────────── */
      /* 题跋跟随自己的容器（.qt-main）铺满，不与图片宽度绑定。
         文字左对齐，换行由容器宽度决定。 */
      .qt-colophon {
        flex:0 0 auto; width:100%; padding:12px 12px 14px;
      }
      .qt-colophon-line { padding:9px 12px 11px }
      .qt-colophon-line .qt-meta { margin-top:0 }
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
      }
      .qt-seals { display:flex; gap:5px; flex:0 0 auto }
      .qt-seal {
        display:inline-flex; align-items:center; justify-content:center;
        width:19px; height:19px; flex:0 0 auto;
        border:1px solid var(--qt-hairline); color:var(--qt-muted); background:transparent;
        font:500 10.5px/1 var(--qt-f-hei);
      }
      .qt-seal[data-on="1"] { background:var(--qt-ink); border-color:var(--qt-ink); color:var(--qt-paper) }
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
      /* 「AI 写了新版本」：人正在打字时不抢输入框，挂一条可点的链接 */
      .qt-remote {
        margin-left:6px; padding:0; border:0; background:transparent; cursor:pointer;
        color:var(--qt-eye); font:400 11px/1 var(--qt-f-hei); white-space:nowrap;
        text-decoration:underline; text-underline-offset:3px;
      }
      .qt-remote:hover { color:var(--qt-ink) }
      .qt-promptwrap { position:relative; border-bottom:1px solid var(--qt-hairline) }
      /* @ 补全浮层 */
      .qt-atpop {
        position:absolute; left:0; top:calc(100% + 3px); z-index:30;
        display:flex; flex-direction:column; padding:4px;
        width:min(100%, 260px); max-height:176px; overflow-y:auto;
        background:var(--qt-paper); border:1px solid var(--qt-hairline);
        box-shadow:0 8px 20px rgba(0,0,0,.3);
      }
      .qt-atitem {
        display:flex; align-items:center; gap:8px; width:100%; padding:5px 6px;
        border:0; background:transparent; cursor:pointer; text-align:left;
        color:var(--qt-ink2); font:400 11px/1.3 var(--qt-f-hei);
      }
      .qt-atitem img {
        width:24px; height:24px; flex:0 0 auto; object-fit:cover; display:block;
        border:1px solid var(--qt-hairline);
      }
      .qt-atitem[data-on="1"] { background:var(--qt-ink); color:var(--qt-paper) }
      .qt-atitem[data-on="1"] img { border-color:transparent }
      .qt-atno { flex:0 0 auto; font-variant-numeric:tabular-nums; opacity:.85 }
      .qt-atp { min-width:0; overflow:hidden; text-overflow:ellipsis; white-space:nowrap }
      .qt-atempty { padding:6px; font:300 11px/1.4 var(--qt-f-hei); color:var(--qt-muted) }

      /* 起步样例（空舞台） */
      .qt-starters { display:flex; flex-direction:column; gap:0; width:100%; max-width:360px }
      .qt-starters .lead { margin:0 0 10px; font:400 15px/1.8 var(--qt-f-kai); color:var(--qt-muted) }
      .qt-prompt {
        display:block; width:100%; resize:none; border:0; background:transparent; outline:none;
        padding:2px 2px 8px; min-height:56px; max-height:148px; color:var(--qt-ink);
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
      .qt-dditem[data-on="1"] { background:var(--qt-ink); color:var(--qt-paper) }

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

      /* ── 素材行：输入的图，来自图库 ─────────────────────── */
      .qt-refrow { display:flex; align-items:center; gap:9px; margin-bottom:10px }
      .qt-refk { flex:0 0 auto; width:34px; font:300 11px/1 var(--qt-f-hei); color:var(--qt-muted) }
      .qt-refs { display:flex; align-items:center; gap:6px; flex-wrap:wrap; min-width:0 }
      .qt-refitem { position:relative; width:44px; height:44px; flex:0 0 auto; border:1px solid var(--qt-hairline); overflow:hidden }
      .qt-refitem { cursor:pointer }
      .qt-refitem:hover img { opacity:.82 }
      .qt-refitem img { width:100%; height:100%; object-fit:cover; display:block }
      .qt-refitem b {
        position:absolute; left:3px; top:3px; min-width:14px; height:14px;
        display:flex; align-items:center; justify-content:center;
        background:var(--qt-ink); color:var(--qt-paper);
        font:500 9px/1 var(--qt-f-hei); font-variant-numeric:tabular-nums;
      }
      .qt-refitem .qt-drop {
        position:absolute; right:0; top:0; width:14px; height:14px; padding:0; border:0;
        display:flex; align-items:center; justify-content:center;
        background:var(--qt-chip); color:var(--qt-muted); cursor:pointer; opacity:0;
        font:400 11px/1 var(--qt-f-hei);
      }
      .qt-refitem:hover .qt-drop { opacity:1 }
      .qt-refitem .qt-peek {
        position:absolute; right:0; bottom:0; width:14px; height:14px; padding:0; border:0;
        display:flex; align-items:center; justify-content:center;
        background:var(--qt-chip); color:var(--qt-muted); cursor:pointer; opacity:0;
      }
      .qt-refitem:hover .qt-peek { opacity:1 }
      .qt-refitem .qt-peek:hover { background:var(--qt-ink); color:var(--qt-paper) }
      .qt-refitem .qt-drop:hover { background:var(--qt-ink); color:var(--qt-paper) }
      /* 键盘和触控够不到「只在悬停时出现」的按钮：补焦点揭示，触屏上干脆常显。 */
      .qt-refitem:focus-within .qt-drop, .qt-refitem:focus-within .qt-peek { opacity:1 }
      @media (hover:none) { .qt-refitem .qt-drop, .qt-refitem .qt-peek { opacity:1 } }
      .qt-refadd {
        width:44px; height:44px; flex:0 0 auto; border:1px dashed var(--qt-hairline);
        background:transparent; color:var(--qt-muted); font:300 20px/1 var(--qt-f-hei); cursor:pointer;
      }
      .qt-refadd:hover { border-color:var(--qt-muted); color:var(--qt-ink) }
      .qt-refempty { display:flex; align-items:center; gap:7px; margin-bottom:10px }
      .qt-refempty .v { font:300 11px/1.4 var(--qt-f-hei); color:var(--qt-muted) }

      /* 舞台上的快捷「作为素材」 */
      .qt-tomake {
        position:absolute; right:10px; bottom:10px; z-index:4;
        padding:5px 9px; border:1px solid var(--qt-hairline); background:var(--qt-chip);
        font:400 11px/1 var(--qt-f-hei); color:var(--qt-ink2); cursor:pointer;
        opacity:0; transition:opacity .14s ease;
      }
      .qt-stage:hover .qt-tomake { opacity:1 }
      .qt-tomake:hover { background:var(--qt-ink); border-color:var(--qt-ink); color:var(--qt-paper) }

      /* ── 图库页：同一块面板的选材模式 ───────────────────── */
      .qt-lib { min-height:0; display:flex; flex-direction:column }
      .qt-libbody { flex:1 1 auto; min-height:0; overflow-y:auto; padding:12px }
      .qt-libgrid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:6px }
      .qt-cell {
        position:relative; aspect-ratio:1/1; border:0; padding:0; cursor:pointer;
        overflow:hidden; background:var(--qt-matte);
      }
      .qt-cell img { width:100%; height:100%; object-fit:cover; display:block }
      /* 记号：同一套方框，空心=已在草稿，实心=本轮选中，空槽=可选 */
      .qt-no {
        position:absolute; left:4px; top:4px; z-index:2; min-width:15px; height:15px;
        display:flex; align-items:center; justify-content:center;
        background:var(--qt-ink); color:var(--qt-paper);
        font:500 9.5px/1 var(--qt-f-hei); font-variant-numeric:tabular-nums;
      }
      .qt-no.is-ref { background:transparent; color:var(--qt-ink); box-shadow:inset 0 0 0 1px var(--qt-ink) }
      .qt-slot {
        position:absolute; left:4px; top:4px; z-index:2; width:15px; height:15px;
        box-shadow:inset 0 0 0 1px rgba(255,255,255,.45);
      }
      .qt-badge {
        position:absolute; left:0; bottom:0; z-index:2; padding:3px 5px;
        background:rgba(0,0,0,.62); color:#d8ddd6; font:400 9.5px/1 var(--qt-f-hei);
      }
      .qt-addcell {
        aspect-ratio:1/1; border:1px dashed var(--qt-hairline); background:transparent;
        color:var(--qt-muted); font:300 26px/1 var(--qt-f-hei); cursor:pointer;
      }
      .qt-addcell:hover { border-color:var(--qt-muted); color:var(--qt-ink) }
      .qt-libempty {
        display:flex; flex-direction:column; align-items:center; justify-content:center;
        gap:14px; padding:56px 20px; text-align:center;
      }
      .qt-libempty .qt-addcell { width:64px; height:64px }
      .qt-libempty p { margin:0; font:400 12px/1.7 var(--qt-f-kai); color:var(--qt-muted) }
      .qt-libempty b { display:block; font:400 12px/1.6 var(--qt-f-hei); color:var(--qt-ink2) }

      /* ── 大图 ───────────────────────────────────────────── */
      .qt-viewer { flex:1 1 auto; min-height:0; display:flex; flex-direction:column; overflow:hidden }
      .qt-viewimg { flex:1 1 auto; min-height:0; display:flex; align-items:center; justify-content:center; padding:12px }
      .qt-viewimg img { max-width:100%; max-height:100%; object-fit:contain; display:block }
      /* 大图页是来读这张图的：题跋不截断，太长就自己滚 */
      .qt-viewer .qt-colophon { max-height:42%; overflow-y:auto; padding-bottom:16px }
      .qt-refsrc {
        flex:0 0 auto; display:flex; align-items:center; gap:9px;
        padding:0 12px 10px;
      }
      .qt-refsrc .qt-refitem { width:38px; height:38px }
      .qt-hchev {
        width:18px; height:20px; padding:0; border:0; background:transparent;
        color:var(--qt-muted); cursor:pointer; font:400 14px/1 var(--qt-f-hei);
      }
      .qt-hchev:hover:not([disabled]) { color:var(--qt-ink) }
      .qt-hchev[disabled] { opacity:.35; cursor:default }

      /* ── 宽屏与窄屏 ─────────────────────────────────────── */
      @container (min-width:760px) {
        .qt-verse { font-size:17.5px; line-height:1.8 }
        .qt-colophon { padding:16px 12px 15px }
        .qt-rows { grid-template-columns:1fr 1fr; column-gap:24px }
        .qt-rows .qt-row:nth-child(2) { border-top:0 }
      }
      @container (min-width:1040px) {
        .qt-main {
          display:grid; grid-template-columns:minmax(0,1fr) 330px; gap:20px;
        }
        .qt-left { min-width:0 }
        .qt-work {
          grid-column:2; grid-row:1; min-width:0;
          padding:16px 0 0;
        }
        .qt-rows { grid-template-columns:minmax(0,1fr) }
        .qt-rows .qt-row:nth-child(2) { border-top:1px solid var(--qt-rule) }
      }
      @container (max-width:520px) {
        .qt-seal, .qt-no { width:13px; height:13px; min-width:13px; margin:3px; font-size:8px }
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
      if (job?.kind === 'imported') {
        const out = []
        if (job.width) out.push(['尺寸', `${job.width}×${job.height}`])
        out.push(['来源', '导入'])
        return out
      }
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

    // 刻度环：12 道刻线 + 一道进度弧（SVG，不依赖动画）
    function Ring({ pct }) {
      const size = 88
      const mid = size / 2
      const radius = 36
      const circumference = 2 * Math.PI * radius
      const ratio = pct == null ? 0 : Math.max(0, Math.min(100, pct)) / 100
      const tickLen = 5
      const tickGap = (2 * Math.PI * (radius + 8)) / 12 - tickLen
      return h('div', { className: 'qt-ring' },
        h('svg', { viewBox: `0 0 ${size} ${size}`, 'aria-hidden': 'true' },
          h('circle', {
            className: 'qt-ticks', cx: mid, cy: mid, r: radius + 8, fill: 'none',
            strokeDasharray: `${tickLen} ${tickGap}`, transform: `rotate(-90 ${mid} ${mid})`,
          }),
          h('circle', {
            className: 'qt-arc', cx: mid, cy: mid, r: radius, fill: 'none',
            strokeDasharray: circumference, strokeDashoffset: circumference * (1 - ratio),
            transform: `rotate(-90 ${mid} ${mid})`,
          })),
        h('span', { className: 'qt-pct' }, pct == null ? '…' : `${pct}%`))
    }

    /** 一个缩略图。useImageSrc 放在组件里，避免在 map 中调用钩子。 */
    // 用 div 而不是 button：素材缩略图里还要放「移出」按钮，嵌套按钮是非法 HTML。
    function Thumb({ id, className, title, kind, on, order, onClick, children }) {
      const src = useImageSrc(id)
      const props = {
        className, title, onClick, role: 'button', tabIndex: 0,
        onKeyDown: event => {
          if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); onClick?.() }
        },
      }
      if (kind !== undefined) props['data-kind'] = kind
      if (on !== undefined) props['data-on'] = on ? '1' : '0'
      return h('div', props,
        src == null ? null : h('img', { src, alt: '' }),
        order == null ? null : h('b', null, String(order)),
        children)
    }

    /** 台口那扇门上的最新一张。 */
    function DoorFace({ id }) {
      const src = useImageSrc(id)
      return src == null ? React.createElement('span', { className: 'qt-vac' }) : React.createElement('img', { src, alt: '' })
    }

    /** 图库格子：图 + 角标 + 序号记号。 */
    function LibCell({ item, mark, isRef, onClick }) {
      const src = useImageSrc(item.id)
      return h('button', {
        type: 'button', className: 'qt-cell', onClick,
        'data-kind': item.kind, 'data-ref': isRef ? '1' : '0',
      },
        src == null ? null : h('img', { src, alt: '' }),
        mark,
        item.kind === 'imported' ? h('span', { className: 'qt-badge' }, '导入') : null)
    }

    /** @ 补全里的一项：缩略图 + 序号。 */
    function AtItem({ n, item, on, onPick }) {
      const src = useImageSrc(item.id)
      return h('button', {
        type: 'button', className: 'qt-atitem', 'data-on': on ? '1' : '0',
        onMouseDown: event => { event.preventDefault(); onPick(n) },
      },
        src == null ? null : h('img', { src, alt: '' }),
        h('span', { className: 'qt-atno' }, `@${n}`),
        h('span', { className: 'qt-atp' }, (item.prompt ?? '').slice(0, 26) || '导入的图'))
    }

    /** 舞台：最新一张结果，或正在显影的那一次。 */
    function Stage({ item, running, pct, onMakeRef, onOpen, starters, onUseStarter }) {
      const src = useImageSrc(item?.id ?? null)
      if (running != null) {
        return h('div', { className: 'qt-stage' },
          h('div', { className: 'qt-develop' },
            h(Ring, { pct }),
            h('span', { className: 'qt-word' }, STAGE[running.progress?.stage] ?? '显影')))
      }
      if (item == null) {
        return h('div', { className: 'qt-stage' },
          starters
            ? h('div', { className: 'qt-starters' },
              h('p', { className: 'lead' }, '还没有生成过。先从这三个里挑一个。'),
              STARTERS.map(text => h('button', {
                key: text, type: 'button', className: 'qt-starter',
                onClick: () => onUseStarter(text),
              }, text)))
            : null)
      }
      if (src == null) return h('div', { className: 'qt-stage' })
      const ar = item.width && item.height ? `${item.width} / ${item.height}` : '1'
      return h('div', { className: 'qt-stage', 'data-shot': '1', style: { '--qt-ar': ar } },
        h('img', {
          src, alt: item.prompt ?? '', title: '点击看大图',
          onClick: () => onOpen(item),
        }),
        h('button', {
          type: 'button', className: 'qt-tomake',
          onClick: event => { event.stopPropagation(); onMakeRef(item) },
        }, '作为素材'))
    }

    /**
     * 种子输入框自己管显示：受控转数字会打架——清空得到 0、敲一个「-」得到 NaN，
     * 后端返回旧值再把它弹回去。这里只提交合法整数，非法值失焦时还原。
     */
    function SeedInput({ value, onCommit }) {
      const [text, setText] = React.useState(String(value ?? -1))
      const [focused, setFocused] = React.useState(false)
      React.useEffect(() => {
        if (!focused) setText(String(value ?? -1))
      }, [value, focused])
      const valid = /^-?\d+$/.test(text)
      return h('input', {
        className: 'qt-seedin', type: 'text', inputMode: 'numeric', value: text,
        onFocus: () => setFocused(true),
        onBlur: () => {
          setFocused(false)
          if (!valid) setText(String(value ?? -1))
        },
        onChange: event => {
          const raw = event.target.value
          setText(raw)
          if (/^-?\d+$/.test(raw)) onCommit(Number(raw))
        },
      })
    }

    function Workbench({ sessionId }) {
      const [state, setState] = React.useState({ draft: {}, library: [], running: null, server: {} })
      const [busy, setBusy] = React.useState(false)
      const [error, setError] = React.useState(null)
      const [view, setView] = React.useState('gen')
      const [pick, setPick] = React.useState(false)
      const [picked, setPicked] = React.useState([])
      const [viewing, setViewing] = React.useState(null)
      const [pickOrigin, setPickOrigin] = React.useState('gen')
      const [menu, setMenu] = React.useState(false)
      const [rewriting, setRewriting] = React.useState(false)
      /** 人正在打字时，agent 写回的新提示词先挂起，别把输入框里的句子换掉 */
      const [remotePrompt, setRemotePrompt] = React.useState(null)
      /** 正在输入的 @ 引用：{start, end, query} | null */
      const [atRef, setAtRef] = React.useState(null)
      const [atIndex, setAtIndex] = React.useState(0)
      const sessionRef = React.useRef(sessionId)
      const stateRef = React.useRef(state)
      const dirty = React.useRef(false)
      const pushSeq = React.useRef(0)
      /** 挂起中的远端提示词：非 null 表示「人还没决定要不要」 */
      const pendingRemote = React.useRef(null)
      const lastJson = React.useRef('')
      const promptRef = React.useRef(null)
      const pctRef = React.useRef({ id: null, max: 0 })
      const fileRef = React.useRef(null)
      stateRef.current = state

      const refresh = React.useCallback(async () => {
        try {
          const next = await call(`qwenImage.state?session=${encodeURIComponent(sessionRef.current)}`)
          if (dirty.current) return
          const text = JSON.stringify(next)
          if (text === lastJson.current) return
          lastJson.current = text
          // 人正在打字（或已经挂着一版没决定）、而服务端的提示词被换成了别的：
          // 不抢输入框，挂一条可点的链接。
          const typing = document.activeElement === promptRef.current
          const localPrompt = stateRef.current?.draft?.prompt ?? ''
          const remote = next.draft?.prompt ?? ''
          if (remote === localPrompt) {
            pendingRemote.current = null
            setRemotePrompt(null)
            setState(next)
            return
          }
          if (typing || pendingRemote.current !== null) {
            pendingRemote.current = remote
            setRemotePrompt(remote)
            setState({ ...next, draft: { ...next.draft, prompt: localPrompt } })
            return
          }
          setState(next)
        } catch {
          // 轮询失败不打断界面，下一轮再来
        }
      }, [])

      React.useEffect(() => {
        void refresh()
        const timer = setInterval(() => { void refresh() }, 1000)
        return () => clearInterval(timer)
      }, [refresh])

      const draft = state.draft ?? {}
      const library = state.library ?? []
      const running = state.running ?? null
      const server = state.server ?? {}
      const ready = server.status === 'ready'
      const owned = server.owned === true
      const sState = server.status ?? 'stopped'
      const prompt = typeof draft.prompt === 'string' ? draft.prompt : ''
      const refs = Array.isArray(draft.refs) ? draft.refs : []
      const byId = React.useMemo(() => {
        const map = new Map()
        for (const item of library) map.set(item.id, item)
        return map
      }, [library])
      const latest = React.useMemo(
        () => library.find(item => item.kind === 'generated') ?? null,
        [library],
      )
      const current = viewing != null ? byId.get(viewing) ?? null : null
      const viewingSrc = useImageSrc(current?.id ?? null)
      const viewIndex = current == null ? -1 : library.findIndex(item => item.id === current.id)
      const prevItem = viewIndex > 0 ? library[viewIndex - 1] : null
      const nextItem = viewIndex >= 0 && viewIndex < library.length - 1 ? library[viewIndex + 1] : null

      const rawPct = running?.progress?.completed != null && running.progress.total
        ? Math.round((running.progress.completed / running.progress.total) * 100)
        : null
      if (running != null) {
        if (pctRef.current.id !== running.id) pctRef.current = { id: running.id, max: 0 }
        if (rawPct != null) pctRef.current.max = Math.max(pctRef.current.max, rawPct)
      }
      const pct = running == null ? null : (pctRef.current.max > 0 ? pctRef.current.max : rawPct)

      React.useEffect(() => {
        if (current == null) return undefined
        const onKey = event => {
          if (event.key === 'Escape') { setViewing(null); return }
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return
          const step = event.key === 'ArrowLeft' ? -1 : 1
          const target = library[viewIndex + step]
          if (target !== undefined) { event.preventDefault(); setViewing(target.id) }
        }
        window.addEventListener('keydown', onKey)
        return () => window.removeEventListener('keydown', onKey)
      }, [current?.id, viewIndex, library])

      // 提示词框跟着内容长，封顶 360 后内部滚动
      React.useEffect(() => {
        const el = promptRef.current
        if (el == null) return
        el.style.height = 'auto'
        el.style.height = `${Math.min(el.scrollHeight, 148)}px`
      }, [prompt])

      const canSend = ready && !busy && running == null && prompt.trim() !== ''
        && refs.every(id => byId.has(id))

      const push = React.useCallback(async patch => {
        const mine = ++pushSeq.current
        dirty.current = true
        setState(previous => ({ ...previous, draft: { ...(previous.draft ?? {}), ...patch } }))
        try {
          const payload = await call(`qwenImage.draft?session=${encodeURIComponent(sessionRef.current)}`, {
            method: 'POST', body: JSON.stringify({ patch }),
          })
          // 每次按键都是一个请求：乱序返回时，旧响应不能把新的输入回退。
          if (mine === pushSeq.current) setState(previous => ({ ...previous, draft: payload.draft }))
        } catch (caught) {
          setError(`保存参数失败：${String(caught?.message ?? caught)}`)
        } finally {
          if (mine === pushSeq.current) dirty.current = false
        }
      }, [])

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

      const generate = async () => {
        if (!canSend) return
        setBusy(true); setError(null)
        try {
          // 挂着的远端版本没采用：生成的是面板上这一版，不能让它偷偷生效。
          if (pendingRemote.current !== null) {
            pendingRemote.current = null
            setRemotePrompt(null)
            await push({ prompt })
          }
          await call(`qwenImage.generate?session=${encodeURIComponent(sessionRef.current)}`, {
            method: 'POST', body: JSON.stringify({ overrides: {} }),
          })
        } catch (caught) {
          setError(`生成失败：${String(caught?.message ?? caught)}`)
        } finally {
          setBusy(false)
        }
      }

      const startServer = action => {
        void act('qwenImage.server', { action }, action === 'start' ? '启动' : '停止')
      }

      const openPicker = () => {
        setPicked([])
        setPick(true)
        setPickOrigin('gen')
        setView('lib')
      }

      const closeLibrary = () => {
        setPick(false)
        setPicked([])
        setView('gen')
      }

      const finishPicking = () => {
        if (picked.length === 0) { closeLibrary(); return }
        const next = [...refs]
        for (const id of picked) if (!next.includes(id)) next.push(id)
        void push({ refs: next })
        closeLibrary()
      }

      const addRef = id => {
        if (id == null || refs.includes(id)) return
        void push({ refs: [...refs, id] })
      }

      // 触发条件：@ 前面不是拉丁字母/下划线。中文连写（「一只猫@」）必须能弹出来，
      // 而邮箱和 `iPhone@2` 这类不弹；行首、空格、标点、CJK 都算边界。
      const detectAt = (value, caret) => {
        const upto = value.slice(0, caret)
        const found = /(^|[^A-Za-z_])@(\d*)$/.exec(upto)
        if (found == null) return null
        return { start: caret - found[2].length - 1, end: caret, query: found[2] }
      }

      const applyAt = entry => {
        if (atRef == null) return
        const el = promptRef.current
        const n = typeof entry === 'number' ? entry : Number(entry?.n)
        if (!Number.isFinite(n)) return
        const token = `@${n} `
        const next = `${prompt.slice(0, atRef.start)}${token}${prompt.slice(atRef.end)}`
        setAtRef(null)
        void push({ prompt: next })
        requestAnimationFrame(() => {
          if (el == null) return
          const caret = atRef.start + token.length
          el.focus()
          el.setSelectionRange(caret, caret)
        })
      }

      const insertRef = n => {
        setAtRef(null)
        const el = promptRef.current
        const token = `@${n}`
        if (el == null) { void push({ prompt: `${prompt}${prompt.endsWith(' ') || prompt === '' ? '' : ' '}${token} ` }); return }
        const start = el.selectionStart ?? prompt.length
        const end = el.selectionEnd ?? start
        const next = `${prompt.slice(0, start)}${token} ${prompt.slice(end)}`
        void push({ prompt: next })
        requestAnimationFrame(() => {
          el.focus()
          el.setSelectionRange(start + token.length + 1, start + token.length + 1)
        })
      }

      // 移出一张素材时，提示词里的序号要跟着重排：用户指的是「那张图」，不是「那个数字」
      const dropRef = id => {
        const index = refs.indexOf(id)
        const next = refs.filter(item => item !== id)
        let rewritten = prompt
        if (index >= 0 && prompt.includes('@')) {
          const CJK = /[\u3000-\u303f\u3400-\u9fff\uff00-\uffef]/
          rewritten = prompt
            // 连两边的空白一起吃进来：否则删掉 @1 会留下「一只 的猫」这种孤零零的空格
            .replace(/(\s*)@(\d+)(\s*)/g, (match, before, digits, after, offset, whole) => {
              const n = Number(digits)
              if (n < index + 1) return match
              if (n > index + 1) return `${before}@${n - 1}${after}`
              if (before === '' || after === '') return ''
              const left = whole[offset - 1] ?? ''
              const right = whole[offset + match.length] ?? ''
              // 中文贴着（中文本来就不用空格），西文留一个空格
              return CJK.test(left) || CJK.test(right) ? '' : ' '
            })
            .replace(/\s+([，。、；：！？])/g, '$1')
            .replace(/([，。、；：！？])\s+(?=[，。、；：！？])/g, '$1')
            .trim()
        }
        const patch = { refs: next }
        if (rewritten !== prompt) {
          patch.prompt = rewritten
          if (new RegExp(`@${index + 1}(?!\\d)`).test(prompt)) {
            setError(`已移出素材，提示词里引用它的 @${index + 1} 也一并删掉了`)
          }
        }
        void push(patch)
      }

      const importFile = event => {
        const file = event.target.files?.[0]
        event.target.value = ''
        if (file == null) return
        if (file.size > 12 * 1024 * 1024) { setError('图片不能超过 12 MB'); return }
        const reader = new FileReader()
        reader.onload = () => { void act('qwenImage.import', { dataUrl: String(reader.result) }, '导入') }
        reader.readAsDataURL(file)
      }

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
        const before = prompt
        const started = Date.now()
        const timer = setInterval(async () => {
          await refresh()
          if ((stateRef.current?.draft?.prompt ?? '') !== before || Date.now() - started > 90_000) {
            clearInterval(timer); setRewriting(false)
          }
        }, 1200)
      }

      const currentRatio = ratioOf(draft.width, draft.height)
      const currentScale = scaleOf(draft.width, draft.height)
      // 显示**真的**那个值：AI 可以把步数设成 9，而菜单里只有 8/10/12…
      const activeStep = Number.isFinite(draft.steps) ? draft.steps : 8

      // ── 台口右端的动作随模式换 ────────────────────────────────
      const mode = current != null ? 'view' : view === 'lib' ? (pick ? 'pick' : 'lib') : 'gen'
      const doorFace = library[0]

      const headActions = mode === 'gen'
        ? [
          h('button', {
            key: 'door', type: 'button', className: 'qt-door',
            title: '图库', 'aria-label': `图库，${library.length} 张`,
            onClick: () => { setPicked([]); setPick(false); setView('lib') },
          },
            doorFace == null ? h('span', { className: 'qt-vac' }) : h(DoorFace, { id: doorFace.id }),
            h('b', null, `${library.length} 张`)),
        ]
        : mode === 'lib'
          ? [
            h('span', { key: 'n', className: 'qt-hcount' }, `${library.length} 张`),
            library.length === 0 ? null : h('button', {
              key: 'pick', type: 'button', className: 'qt-hlink',
              onClick: () => { setPicked([]); setPick(true); setPickOrigin('lib') },
            }, '选素材'),
            h('button', {
              key: 'x', type: 'button', className: 'qt-hx', 'aria-label': '关闭图库',
              onClick: closeLibrary,
            }, '✕'),
          ]
          : mode === 'pick'
            ? [
              h('span', { key: 'n', className: 'qt-hcount' }, `已选 ${picked.length}`),
              h('button', {
                key: 'cancel', type: 'button', className: 'qt-hlink',
                onClick: () => {
                  setPick(false); setPicked([])
                  setView(pickOrigin === 'lib' ? 'lib' : 'gen')
                },
              }, '取消'),
              h('button', {
                key: 'done', type: 'button', className: 'qt-hdone', onClick: finishPicking,
              }, picked.length === 0 ? '完成' : `完成 · ${picked.length}`),
            ]
            : [
              h('button', {
                key: 'back', type: 'button', className: 'qt-hx', 'aria-label': '关闭大图',
                onClick: () => setViewing(null),
              }, '✕'),
              h('button', {
                key: 'prev', type: 'button', className: 'qt-hchev', 'aria-label': '上一张',
                disabled: prevItem == null,
                onClick: () => { if (prevItem != null) setViewing(prevItem.id) },
              }, '‹'),
              h('span', { key: 'pos', className: 'qt-hcount' }, `${viewIndex + 1} / ${library.length}`),
              h('button', {
                key: 'next', type: 'button', className: 'qt-hchev', 'aria-label': '下一张',
                disabled: nextItem == null,
                onClick: () => { if (nextItem != null) setViewing(nextItem.id) },
              }, '›'),
              h('button', {
                key: 'use', type: 'button', className: 'qt-hchip',
                onClick: () => { addRef(current.id); setViewing(null); closeLibrary() },
              }, '作为素材'),
            ]

      const head = h('div', { className: 'qt-head' },
        h('button', {
          type: 'button', className: 'qt-power',
          'data-s': sState, 'data-owned': owned ? '1' : '0',
          disabled: busy || sState === 'starting' || sState === 'stopping'
            || (ready && !owned),
          title: ready
            ? (owned ? 'Qwen-Image 2.1 · 停止服务' : '服务不是本插件启动的，不能从这里停止')
            : `Qwen-Image 2.1 · 启动服务`,
          onClick: () => startServer(ready ? 'stop' : 'start'),
        }, sState === 'starting'
          ? '启动中…'
          : sState === 'stopping'
            ? '停止中…'
            : ready ? '停止服务' : '启动服务'),
        h('div', { className: 'qt-hact' }, headActions))

      const importInput = h('input', {
        ref: fileRef, type: 'file', accept: 'image/png,image/jpeg,image/webp',
        style: { display: 'none' }, onChange: importFile,
      })

      // ── 图库 / 选材 ──────────────────────────────────────────
      if (mode === 'lib' || mode === 'pick') {
        const cells = []
        if (library.length === 0) {
          cells.push(h('button', {
            key: 'add', type: 'button', className: 'qt-addcell', 'aria-label': '导入图片',
            onClick: () => fileRef.current?.click(),
          }, '＋'))
        } else {
          for (const item of library) {
            const refIndex = refs.indexOf(item.id)
            const pickIndex = picked.indexOf(item.id)
            let mark = null
            if (refIndex >= 0) {
              mark = h('span', { className: 'qt-no is-ref' }, String(refIndex + 1))
            } else if (mode === 'pick') {
              mark = pickIndex >= 0
                ? h('span', { className: 'qt-no' }, String(refs.length + pickIndex + 1))
                : h('span', { className: 'qt-slot' })
            }
            cells.push(h(LibCell, {
              key: item.id, item, mark, isRef: refIndex >= 0,
              onClick: () => {
                if (mode !== 'pick') { setViewing(item.id); return }
                // 已在草稿里的图：点它是「引用它」，和素材行同一个手势
                if (refIndex >= 0) { insertRef(refIndex + 1); return }
                setPicked(previous => previous.includes(item.id)
                  ? previous.filter(id => id !== item.id)
                  : [...previous, item.id])
              },
            }))
          }
        }
        return h('div', { className: 'qt-host' },
          h('style', null, CSS),
          importInput,
          h('div', { className: 'qt-panel' },
            head,
            h('div', { className: 'qt-lib' },
              h('div', { className: 'qt-libbody' },
                library.length === 0
                  ? h('div', { className: 'qt-libempty' },
                    h('button', {
                      type: 'button', className: 'qt-addcell',
                      onClick: () => fileRef.current?.click(),
                    }, '＋'),
                    h('p', null, h('b', null, '图库是空的'), '生成的图和导入的图都会落在这里'))
                  : h('div', { className: 'qt-libgrid' },
                    h('button', {
                      key: 'add', type: 'button', className: 'qt-addcell', 'aria-label': '导入图片',
                      onClick: () => fileRef.current?.click(),
                    }, '＋'),
                    cells)))))
      }

      // ── 大图 ─────────────────────────────────────────────────
      if (mode === 'view') {
        return h('div', { className: 'qt-host' },
          h('style', null, CSS),
          importInput,
          h('div', { className: 'qt-panel' },
            head,
            h('div', { className: 'qt-viewer' },
              h('div', { className: 'qt-viewimg' },
                viewingSrc == null ? null : h('img', { src: viewingSrc, alt: '' })),
              (Array.isArray(current.refs) && current.refs.length > 0) ? h('div', { className: 'qt-refsrc' },
                h('span', { className: 'qt-refk' }, '来源'),
                h('div', { className: 'qt-refs' },
                  current.refs.map((id, index) => h(Thumb, {
                    key: id, id, className: 'qt-refitem', order: index + 1,
                    title: `看 @${index + 1}`,
                    onClick: () => setViewing(id),
                  })))) : null,
              h('div', { className: 'qt-colophon' },
                h('p', { className: 'qt-verse' }, current.prompt ?? ''),
                h('div', { className: 'qt-meta' },
                  h(Record, { idx: null, pairs: pairsOf(current) }),
                  h('div', { className: 'qt-seals' },
                    h('span', { className: 'qt-seal', 'data-on': current.who === 'human' ? '1' : '0' }, '你'),
                    h('span', { className: 'qt-seal', 'data-on': current.who === 'ai' ? '1' : '0' }, 'AI')))))))
      }

      // ── 生成页 ───────────────────────────────────────────────
      const items = refs.map(id => byId.get(id)).filter(Boolean)
      const atMatches = atRef == null
        ? []
        : items
          .map((item, index) => ({ n: index + 1, item }))
          .filter(entry => String(entry.n).startsWith(atRef.query))
      const refRow = items.length === 0
        ? h('div', { className: 'qt-refempty' },
          h('span', { className: 'qt-refk' }, '素材'),
          h('button', { type: 'button', className: 'qt-refadd', onClick: openPicker }, '＋'),
          h('span', { className: 'v' }, '可选'))
        : h('div', { className: 'qt-refrow' },
          h('span', { className: 'qt-refk' }, '素材'),
          h('div', { className: 'qt-refs' },
            items.map((item, index) => h(Thumb, {
              key: item.id, id: item.id, className: 'qt-refitem', order: index + 1,
              title: `插入 @${index + 1}`,
              onClick: () => insertRef(index + 1),
            },
              h('button', {
                type: 'button', className: 'qt-peek', title: '看大图',
                'aria-label': '看大图',
                onClick: event => { event.stopPropagation(); setViewing(item.id) },
              }, h('svg', { viewBox: '0 0 12 12', width: 9, height: 9, 'aria-hidden': 'true' },
                h('circle', { cx: 5, cy: 5, r: 3.4, fill: 'none', stroke: 'currentColor', strokeWidth: 1.3 }),
                h('path', { d: 'M7.6 7.6 L10.4 10.4', stroke: 'currentColor', strokeWidth: 1.3, strokeLinecap: 'round' }))),
              h('button', {
                type: 'button', className: 'qt-drop', title: '移出素材',
                onClick: event => { event.stopPropagation(); dropRef(item.id) },
              }, '×'))),
            h('button', { type: 'button', className: 'qt-refadd', onClick: openPicker }, '＋')))

      // 生成页只留一行事实：正文在下面控制台里，重复一遍没有意义。
      // latest 一定是 generated（上面按 kind 过滤过），导入的图走不到这里。
      const recordLine = latest == null ? [] : [
        ['尺寸', `${latest.width}×${latest.height}`],
        ['步数', String(latest.params?.steps ?? '')],
        ['用时', latest.seconds != null ? `${latest.seconds}s` : ''],
      ].filter(([, value]) => value !== '')

      const colophon = latest == null ? null : h('div', { className: 'qt-colophon qt-colophon-line' },
        h('div', { className: 'qt-meta' },
          h(Record, { idx: null, pairs: recordLine }),
          h('div', { className: 'qt-seals' },
            h('span', { className: 'qt-seal', 'data-on': latest.who === 'human' ? '1' : '0' }, '你'),
            h('span', { className: 'qt-seal', 'data-on': latest.who === 'ai' ? '1' : '0' }, 'AI'))))

      return h('div', { className: 'qt-host' },
        h('style', null, CSS),
        importInput,
        h('div', { className: 'qt-panel' },
          head,
          h('div', { className: 'qt-main' },
            h('div', { className: 'qt-left' },
              h('div', { className: 'qt-figure' },
                h(Stage, {
                  item: latest, running, pct,
                  starters: latest == null && running == null,
                  onUseStarter: text => { void push({ prompt: text }); promptRef.current?.focus() },
                  onMakeRef: item => addRef(item.id),
                  onOpen: item => setViewing(item.id),
                }),
                colophon)),
            h('div', { className: 'qt-work', 'data-off': ready ? '0' : '1' },
              h('div', { className: 'qt-console' },
                refRow,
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
                  h('span', null, '提示词'),
                  // 参数被 AI 改过时也要说一声：印章只说了提示词是谁改的。
                  (state.draftBy === 'ai' && (state.promptBy ?? state.draftBy) !== 'ai')
                    ? h('span', { className: 'qt-note', style: { marginLeft: 0 } }, '参数 AI 改过')
                    : null,
                  remotePrompt == null ? null : h('button', {
                    type: 'button', className: 'qt-remote',
                    title: remotePrompt,
                    onClick: () => {
                      const next = remotePrompt
                      pendingRemote.current = null
                      setRemotePrompt(null)
                      void push({ prompt: next })
                    },
                  }, 'AI 写了新版本，采用'),
                  h('span', { className: 'qt-note' },
                    h('span', { className: 'qt-seal', 'data-on': '1', style: { width: 15, height: 15, fontSize: 9 } },
                      who({ who: state.promptBy ?? state.draftBy })),
                    (state.promptBy ?? state.draftBy) === 'ai' ? 'AI 改过' : '你改过')),

                h('div', { className: 'qt-promptwrap' },
                  h('textarea', {
                    className: 'qt-prompt', ref: promptRef, rows: 2,
                    placeholder: items.length > 0 ? '把 @1 改成…' : '写一句你想要的画面',
                    value: prompt,
                    onChange: event => {
                      const value = event.target.value
                      const caret = event.target.selectionStart ?? value.length
                      void push({ prompt: value })
                      setAtRef(detectAt(value, caret))
                      setAtIndex(0)
                    },
                    onClick: event => {
                      setAtRef(detectAt(event.currentTarget.value, event.currentTarget.selectionStart ?? 0))
                    },
                    onKeyDown: event => {
                      // 提示里写着 Ctrl/⌘+↵：这里必须真的接住它。
                      if ((event.metaKey || event.ctrlKey) && event.key === 'Enter') {
                        event.preventDefault()
                        void generate()
                        return
                      }
                      if (atRef == null) return
                      if (event.key === 'Escape') { setAtRef(null); return }
                      if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
                        event.preventDefault()
                        setAtIndex(index => Math.min(index + 1, atMatches.length - 1))
                        return
                      }
                      if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
                        event.preventDefault()
                        setAtIndex(index => Math.max(index - 1, 0))
                        return
                      }
                      if (event.key === 'Enter' || event.key === 'Tab') {
                        if (atMatches.length === 0) return
                        event.preventDefault()
                        applyAt(atMatches[Math.min(atIndex, atMatches.length - 1)].n)
                      }
                    },
                  }),
                  atRef == null ? null : h('div', { className: 'qt-atpop' },
                    atMatches.length === 0
                      ? h('div', { className: 'qt-atempty' }, '还没有素材')
                      : atMatches.slice(0, 4).map((entry, index) => h(AtItem, {
                        key: entry.n, n: entry.n, item: entry.item,
                        on: index === Math.min(atIndex, Math.min(atMatches.length, 4) - 1),
                        onPick: applyAt,
                      })))),

                h('div', { className: 'qt-rows' },
                  h('div', { className: 'qt-row' },
                    h('span', { className: 'qt-k' }, '比例'),
                    h('div', { className: 'qt-ctl' }, h('div', { className: 'qt-seg' },
                      RATIOS.map(([label]) => h('button', {
                        key: label, type: 'button', className: 'qt-chipbtn',
                        'aria-pressed': String(currentRatio === label),
                        onClick: () => {
                          const [w, hh] = sizeFor(label, currentScale)
                          void push({ width: w, height: hh })
                        },
                      }, label))))),
                  h('div', { className: 'qt-row' },
                    h('span', { className: 'qt-k' }, '尺寸'),
                    h('div', { className: 'qt-ctl' },
                      h('div', { className: 'qt-seg' },
                        SCALES.map(([scale, label]) => h('button', {
                          key: label, type: 'button', className: 'qt-chipbtn',
                          'aria-pressed': String(currentScale === scale),
                          onClick: () => {
                            const [w, hh] = sizeFor(currentRatio, scale)
                            void push({ width: w, height: hh })
                          },
                        }, label))),
                      h('span', { className: 'qt-note' }, `${draft.width}×${draft.height}`))),
                  h('div', { className: 'qt-row' },
                    h('span', { className: 'qt-k' }, '步数'),
                    h('div', { className: 'qt-ctl' },
                      h('div', { className: 'qt-dd' },
                        h('button', {
                          type: 'button', className: 'qt-ddbtn', 'aria-expanded': String(menu),
                          onClick: () => setMenu(open => !open),
                        }, `${activeStep} 步`, h('span', null, '▾')),
                        menu ? h('div', { className: 'qt-ddmenu' },
                          STEPS.map(step => h('button', {
                            key: step, type: 'button', className: 'qt-dditem',
                            'data-on': step === activeStep ? '1' : '0',
                            onClick: () => { setMenu(false); void push({ steps: step }) },
                          }, `${step} 步`))) : null),
                      h('span', { className: 'qt-k', style: { paddingLeft: 10 } }, '张数'),
                      h('div', { className: 'qt-seg' },
                        BATCH.map(count => h('button', {
                          key: count, type: 'button', className: 'qt-chipbtn',
                          'aria-pressed': String(draft.batch === count),
                          onClick: () => { void push({ batch: count }) },
                        }, String(count)))))),
                  h('div', { className: 'qt-row' },
                    h('span', { className: 'qt-k' }, '种子'),
                    h('div', { className: 'qt-ctl' },
                      h(SeedInput, {
                        value: draft.seed,
                        onCommit: seed => { void push({ seed }) },
                      }),
                      h('button', {
                        type: 'button', className: 'qt-ghost',
                        onClick: () => { void push({ seed: Math.floor(Math.random() * 1_000_000) }) },
                      }, '换一个种子')))),

                h('button', {
                  type: 'button', className: 'qt-send', disabled: !canSend,
                  onClick: () => { void generate() },
                },
                  running != null ? '显影中' : '生成',
                  h('span', { className: 'qt-hint' }, ENTER)),
              // 唯一的错误出口：本地请求失败或主机算出来的原因（任务失败 / 服务异常）
              (error ?? state.notice?.text) != null
                ? h('p', { className: 'qt-errline', role: 'status' }, error ?? state.notice.text)
                : null)))))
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
