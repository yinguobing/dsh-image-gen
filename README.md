# 图像生成 · dsh-image-gen

DeepSeek Harness 右栏的本地生图工作台。**人和 agent 共用同一份参数草稿和同一个图库**——你调参数、点生成，或者让它调参数、替你生成，双方看到的永远是同一份状态。

![面板](docs/screenshot.jpg)

## 界面

```
┌ 台口 ─────────────────────────────────────┐
│ ● 就绪  Qwen-Image 2.1          停止服务  │   ← 32px，只说状态
├───────────────────────────────────────────┤
│                                           │
│               [ 当前帧 ]                  │   ← 舞台，按图片比例收紧
│                                           │
│  老城骑楼街正在舞狮，里三层外三层的人群…  │   ← 题跋：提示词（楷体）
│  #42  尺寸 1024×1024  步数 8  …  [你][AI] │   ← 记录行 + 作者印
│  ▣ ▣ ▣ ▣ ▣ ▣ ▣ ▣                          │   ← 胶片条，横向，滚轮可滚
├───────────────────────────────────────────┤
│  提示词                      [你] 你改过  │
│  ┌─────────────────────────────────────┐  │
│  │ 写一句你想要的画面                  │  │   ← 自动长高
│  └─────────────────────────────────────┘  │
│  比例  [1:1][3:2][2:3][16:9][9:16]        │
│  尺寸  [1K][1.5K][2K]          768×1376   │
│  步数  [8 步 ▾]      张数  [1][2][3][4]   │
│  种子  [113344]  [换一个种子]             │
│              ┌──────────────┐             │
│              │     生成     │             │
│              └──────────────┘             │
└───────────────────────────────────────────┘
```

宽度 300–1400px 自适应：<1040 单列（控制台在下），≥1040 两列（控制台在右）。

## 它解决什么

本地跑 Qwen-Image 2.1 一般要开 ComfyUI，而节点图对人和 agent 都不友好：没有稳定的命令行，参数藏在一堆节点里，冷启动还慢。

这个插件把引擎换成 [stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp) 的 `sd-server`（单进程、HTTP 接口），前端做成 DSH 的一个侧栏面板：

- **图库**：每次生成是一条横向胶片，点任意一帧切主图
- **题跋**：当前帧的提示词（楷体）、完整参数、作者印
- **控制台**：提示词、比例、分辨率、步数、种子、张数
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

需要先有 `sd-server` 和 Qwen-Image 2.1 的权重。

```bash
# 从本地目录
dsh plugin add /path/to/dsh-image-gen

# 或从 GitHub（装好后在「插件」页启用）
dsh plugin add github:yinguobing/dsh-image-gen
```

也可以直接在 DSH 的 **插件 → 添加插件** 里选目录。

## 配置

装完后在 profile 的 patch 里改 `config`（见 [cordis.patch.yml](cordis.patch.yml)，里面有逐字段注释）：

```yaml
config:
  serverUrl: http://127.0.0.1:8899   # sd-server 地址
  outputDir: /path/to/out            # 图片落盘目录
  serverBin: /path/to/sd-server      # 留空则不能从面板启停
  serverArgs: [...]                  # 模型路径与监听参数
```

**两种配置方式，后者优先**：

1. 随插件来的 `cordis.patch.yml`（装了什么就是什么）
2. `~/.config/dsh-image-gen.json` —— 机器相关的路径写这里，换机器不用改仓库：

```json
{
  "outputDir": "/path/to/out/qwen-image",
  "serverBin": "/opt/qwen-image/sd-server",
  "serverArgs": ["--diffusion-model", "...", "--vae", "...", "--llm", "..."]
}
```

`serverArgs` 至少要包含三个模型文件：

```
--diffusion-model  qwen_image_2.1_turbo_int8_convrot.safetensors
--vae              qwen_image_2.1_vae_bf16.safetensors
--llm              qwen3vl_8b_int8_convrot.safetensors
--max-vram         cuda0=20      # 显存预算，见下
```

`--max-vram` 不是可选项。24G 卡上（24.5G 报数，桌面占约 1G）Qwen-Image 2.1 int8 的
权重就要 15.9G，VAE 解码阶段偶发 `CUDA error: out of memory`，而 ggml 在分配失败时
**直接 abort**，服务进程自杀、`core dump` 十几 G。给它一个 20G 的预算后，运行时会在
超限时降级搬运而不是硬分配——实测采样速度不变（11.2s / 8 步），VAE 解码 1.9s。

## agent 能用的三个工具

| 工具 | 作用 |
|---|---|
| `image_generate` | 用当前草稿出图，可只对本次调用覆盖字段 |
| `image_set_params` | 改共享草稿（你在面板上立刻能看到） |
| `image_history` | 读草稿和最近的帧，包括你在面板里发起的那部分 |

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

## 参考图编辑

面板上「提示词」左边的图片按钮可以挂一张参考图，生成时它会作为 `ref_images` 传给模型，
提示词写成「把这张照片改成…」即可。

前提是服务启动时带 `--llm_vision`。ComfyUI 那套权重把视觉塔和语言模型打包在一个文件里，
张量名是 `model.visual.*`，而 sd.cpp 找的是 `text_encoders.llm.visual.*` —— 直接喂同一个文件会报
`not in model metadata`。用仓库里的脚本抽一次即可：

```bash
python3 tools/extract-vision.py \
  ~/ComfyUI/models/text_encoders/qwen3vl_8b_int8_convrot.safetensors
# 351 个视觉张量 → qwen3vl_8b_vision_bf16.safetensors (1.10 GB)
```

注意：只用 `--llm` 做文生图时这些张量会被跳过，所以这个坑在加上编辑功能之前不会暴露。

agent 侧对应的是 `image_generate({ refImagePath: '/path/to/photo.png' })`。

## 已知限制

- 图库按会话隔离，不跨会话共享
- 参考图一次一张，多图参考（多张 `ref_images`）没做 UI
- 进度百分比由客户端按任务取最大值保证单调——服务端各阶段上报口径不一致
- 默认走 Turbo 的 8 步 / CFG 1.0 调度，换权重需要同步改 `index.js` 里的 sigma 表

## 许可

插件代码 MIT。Qwen-Image 2.1 的权重另有其许可（Qwen Research License），生出来的图的使用范围以那个为准。
