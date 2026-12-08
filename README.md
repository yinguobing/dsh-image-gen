# 图像生成 · dsh-image-gen

DeepSeek Harness 右栏的本地生图工作台。**人和 agent 共用同一份参数草稿和同一个图库**——你调参数、点生成，或者让它调参数、替你生成，双方看到的永远是同一份状态。

> **English** — A Qwen-Image 2.1 workbench in the DeepSeek Harness sidebar. Humans and agents
> share one parameter draft and one gallery, so either side can change the prompt, size, seed
> and reference images and both see every result. It drives a local
> [`sd-server`](https://github.com/leejet/stable-diffusion.cpp) over HTTP; the plugin does not
> load models itself. You need the engine, Qwen-Image weights, and a CUDA machine first — see
> [docs/ENGINE.md](docs/ENGINE.md). Verified on Linux + RTX 3090; macOS is untested.
> Install: `dsh plugin add @yinguobing/dsh-image-gen` (a registry install, so the GUI can
> offer updates), then turn the bundle on in **Plugins**.

<p>
  <img src="docs/screenshot-generate.jpg" width="47%" alt="生成页">
  <img src="docs/screenshot-library.jpg" width="47%" alt="图库页">
</p>

<p><sub>左：生成页 —— 素材 1、2 就是提示词里的 @1、@2　·　右：图库页 —— 空心数字是已在草稿里的素材</sub></p>

## 界面

两页，共用一个侧栏标签。**台口只有一条**：左端是服务，右端随模式换动作。

**生成页**

- **台口**：`启动服务` / `启动中…` / `停止服务` — 文字永远写动作，动作本身就说明了状态
- **舞台**：最新一张结果；悬停右下角出「作为素材」；空时给三个起步样例
- **题跋**：这一张的提示词（楷体，最多四行）、尺寸 / 步数 / 种子 / 用时、作者印
- **控制台**：素材行 → 提示词 → 参数 → 生成

台口右端：`[最新一张] 6 张`（点它进图库）

**图库页**：三列网格，首格虚线 ＋ 导入；生成与导入同处一池，导入带角标。
台口右端变成 `6 张 · 选素材 · ✕`。

**选素材**：从图库进入，格子左上出现记号——空心数字＝已在草稿，实心数字＝本轮选中
（序号接在草稿后面，就是提示词里的 `@n`），空槽＝可选。台口右端 `已选 2 · 取消 · 完成 · 2`。

**大图**：点图库里的图进入。台口右端 `✕ · ‹ · 3 / 57 · › · 作为素材`，键盘左右也能翻。

宽度 300–1400px 自适应：<1040 单列（控制台在下），≥1040 两列（控制台在右）。

## 它解决什么

本地跑 Qwen-Image 2.1 一般要开 ComfyUI，而节点图对人和 agent 都不友好：没有稳定的命令行，参数藏在一堆节点里，冷启动还慢。

这个插件把引擎换成 [stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp) 的 `sd-server`（单进程、HTTP 接口），前端做成 DSH 的一个侧栏面板：

- **图库**：每次生成是一条横向胶片，点任意一帧切主图
- **题跋**：当前帧的提示词（楷体）、完整参数、作者印
- **控制台**：提示词、比例、分辨率、种子、张数（步数由调度表定死，只作事实显示）
- **服务**：面板自己启停 `sd-server`，不常驻

## 人机协作

不是"AI 帮你生图"，是两边共用一个工作台：

| 方向 | 机制 |
|---|---|
| 你改参数 → agent 读 | `image_history` 返回当前草稿 |
| agent 改参数 → 你的面板 | 草稿是同一份，面板每秒同步，那行印会显示最后是谁改的 |
| 你出图 → agent 读 | `image_history` 里有每一帧，带 `who: human` |
| agent 出图 → 你看见 | 新帧出现在胶片条，带 `AI` 印 |

## 安装

这个插件是 [stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp) 的前端，
**采样、显存调度、视觉编码都在引擎里**。装插件之前先有一个能跑的 `sd-server`。

引擎的部署（CUDA 环境、编译、权重、视觉塔、显存预算）写在 **[docs/ENGINE.md](docs/ENGINE.md)**。

```bash
# 引擎跑起来了，再装插件
dsh plugin add @yinguobing/dsh-image-gen
```

装完在 DSH 的 **插件** 页把它打开。三条等价的路子：上面的命令；
**插件 → 添加插件** 里填 `@yinguobing/dsh-image-gen`；或者让 agent 用
`plugin_manager` 的 `install_bundle`。

> 想跟着仓库最新代码走，也可以 `dsh plugin add github:yinguobing/dsh-image-gen`。
> **但 git 装没有版本更新**：插件管理只给按 registry spec 装的包提供 Update，
> git 装的要自己换 commit。

## 配置

插件只需要知道引擎在哪、图存哪。两个来源，后者优先：

1. 随插件来的 `cordis.patch.yml`（装了什么就是什么）
2. `~/.config/dsh-image-gen.json` —— 机器相关的路径写这里，换机器不用改仓库

```json
{
  "outputDir": "/path/to/out/qwen-image",
  "serverBin": "/opt/qwen-image/sd-server",
  "serverArgs": ["--diffusion-model", "...", "--vae", "...", "--llm", "...", "--max-vram", "cuda0=20"]
}
```

- `serverUrl`：sd-server 地址，默认 `http://127.0.0.1:8899`
- `serverBin`：留空则面板不能启停服务，但可以连一个自己起的
- `serverArgs`：**原样转给引擎**。`--max-vram` 和 `--llm_vision` 的含义见 ENGINE.md

## agent 能用的工具

| 工具 | 作用 |
|---|---|
| `image_generate` | 用当前草稿出图，可只对本次调用覆盖字段 |
| `image_set_params` | 改共享草稿（你在面板上立刻能看到） |
| `image_history` | 读草稿和图库条目（含 id），包括你在面板里发起的那部分 |
| `image_import` | 把本地图片导入图库，返回 id，供 `refs` 与提示词里的 `@n` 使用 |

## 提示词改写

面板上**没有**"改写"按钮，这是刻意的（理由见下）。官方的改写提示词存在
[prompts/](prompts/) 里，随包发布。

改写需要一个大语言模型。三种做法，按依赖从少到多：

| 做法 | 依赖 | 说明 |
|---|---|---|
| 在对话里让 agent 改 | 无 | 它读 `prompts/qwen-image-rewrite-zh.md`，按官方规范改写后写回草稿 |
| 接本地小 LLM | Ollama / llama.cpp | 需要第二个服务；3090 上 4B Q4 约 2.5G 显存 |
| 接云端 API | DASHSCOPE_API_KEY | 官方原版路线（`qwen-plus`），但从此不本地 |

对话里的用法：

> 你：把提示词改写一下
> agent：（读官方提示词 → 改写 → `image_set_params` 写回）好了，你看看

为什么不做进 UI：改写会**主动增补**细节（官方规范要求补光影、补质感、补环境）。
在对话里，你看得见改写前后的差异，能立刻说"不是这个意思"；做成按钮，它会悄悄替换掉你写的提示词。
代笔的应该是有判断力的那一方——在这个工作台里就是 agent，而不是按钮背后一个只会扩写的模型。

## 设计

界面不是套模板做的。完整的设计计划和取舍记在两份文档里：

- [design/NOTES.md](design/NOTES.md) —— 第一版：一条卷、一张稿、两个人
- [design/NOTES-v2.md](design/NOTES-v2.md) —— 第二版：把服务提成台口，解决"两行标题"

可以直接打开原型看：`design/preview-v2.html`（单文件，带状态开关）。

## 素材与 @ 引用

图库是**所有图片的唯一容器**：生成的、导入的都在里面。控制台的「素材」行引用其中的条目，
引用方式是 id，草稿里不存路径，所以换机器、换目录都不影响。

素材有多张时，提示词里用 `@1`、`@2` 指代——**序号就是素材行的顺序**：

```
素材   [1] [2] ＋
提示词 把 @1 里的人放到 @2 的场景里
```

提交时插件把它翻成引擎认的格式 `<Picture 1>` / `<Picture 2>`（Qwen-Image 的引用约定）。
越界会直接报错，不会静默丢掉引用。点素材缩略图可以把 `@n` 插到光标处；移出一张时，
提示词里的序号会跟着重排。

agent 侧对应 `image_generate({ refs: ['img_3f2a'] })`，id 从 `image_history` 拿。
本地文件先用 `image_import` 导入图库。

## 已知限制

- **只在 Linux + RTX 3090 上验证**。引擎部署文档也是 CUDA 向的。
  macOS/Windows 大概能跑（spawn、fetch 都跨平台），但 `adoptPid` 读 `/proc/<pid>/cmdline`
  那一步只在 Linux 上有效：插件重载后认不回之前起的服务线程，得自己 kill
- 图库按会话隔离，不跨会话共享
- 图库没有清理和分组：做过的作品和当素材的参考照片混在一池，用久了会失焦
- 图库只保留最近 240 条；更早的条目会从列表里掉出去（文件还在磁盘上）
- 一张卡同时只跑一个作业：另一个会话正在出图时，这边提交会明确报错
- 进度百分比由客户端按任务取最大值保证单调——服务端各阶段上报口径不一致
- 默认走 Turbo 的 8 步 / CFG 1.0 调度；换权重需要同步改 `lib/pure.js` 里的 sigma 表
- **步数不是可调项**：实测引擎按 `custom_sigmas` 的长度走，`sample_steps` 被忽略
  （传 16，job 依然报 `total: 8 steps`）。所以面板上它是固定事实，不是下拉；
  agent 传 `steps` 会被归位到 8

## 发布与分发

发版走 GitHub Actions + npm trusted publishing（OIDC），本地不需要 token。
流程、一次性配置、以及「新包被 npm 挂起审核」怎么处理，见
[docs/PUBLISH.md](docs/PUBLISH.md)。

插件索引不在这个仓库——它在 [yinguobing/dsh-plugins](https://github.com/yinguobing/dsh-plugins)：
一个独立的分发渠道，用户加一个 URL 就能在 DSH 的「发现」页里装。

## 测试

```bash
npm test        # node --test
```

两组测试，都不需要浏览器和引擎：

- `test/pure.test.js` —— 序号翻译（`@n` → `<Picture n>`）、参数边界、文件头解析
- `test/contract.test.js` —— 读源码做契约检查：客户端请求的每条路由都注册了；
  CSS 里用到的 `data-*` / `aria-*` 都真的被渲染；`cursor:pointer` 的类不是只剩样式的死人

第二组是补的债：这个插件已经出过三次「界面写的和服务端写的对不上」（路由名、
属性名、光标与处理函数），静态检查比自觉可靠。写完当天它就当场抓到一个真 bug——
步数下拉的 `.qt-dditem` 类从来没加进 JSX，选中项一直没有样式。顺着这条线追下去，
才发现那个下拉本身也是假的：引擎按 sigma 表走，步数根本不可调（见上面「已知限制」）。

## 许可

插件代码 MIT。Qwen-Image 2.1 的权重另有其许可（Qwen Research License），生出来的图的使用范围以那个为准。
