# 图像生成 · dsh-image-gen

DeepSeek Harness 右栏的本地生图工作台。**人和 agent 共用同一份参数草稿和同一个图库**——你调参数、点生成，或者让它调参数、替你生成，双方看到的永远是同一份状态。

![面板](docs/screenshot.jpg)

## 界面

自上而下五块：

- **台口**：32px 的服务状态条，只说「就绪 / 启动中 / 已停止」和怎么启停
- **舞台**：当前帧，按图片比例收紧高度，两侧不留空档
- **题跋**：这一帧的提示词（楷体）、完整参数、作者印
- **胶片条**：横向排布的历史帧，滚轮可滚，点任意一帧切主图
- **控制台**：生成 / 编辑两种模式，下面是提示词与参数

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

这个插件是 [stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp) 的前端，
**采样、显存调度、视觉编码都在引擎里**。装插件之前先有一个能跑的 `sd-server`。

引擎的部署（CUDA 环境、编译、权重、视觉塔、显存预算）写在 **[docs/ENGINE.md](docs/ENGINE.md)**。

```bash
# 引擎跑起来了，再装插件
dsh plugin add github:yinguobing/dsh-image-gen
```

也可以从本地目录装，或在 DSH 的 **插件 → 添加插件** 里选目录。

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

面板上「生成 / 编辑」是两个模式。编辑模式要一张参考图，提示词变成「把这张照片改成…」。
两种进入方式：

- 看着某一帧点「编辑」——自动把它带进来
- 点开大图，选「拿这张继续改」——用来改别的帧

编辑需要引擎带 `--llm_vision`（视觉塔）。**那是引擎侧的事，不在插件里**：
ComfyUI 的打包权重张量名和 sd.cpp 期望的不一致，要先拆一次，见
[docs/ENGINE.md § 四](docs/ENGINE.md)。

agent 侧对应 `image_generate({ refImagePath })` 或 `image_set_params({ mode: 'edit', refImagePath })`。

## 已知限制

- 图库按会话隔离，不跨会话共享
- 参考图一次一张，多图参考（多张 `ref_images`）没做 UI
- 进度百分比由客户端按任务取最大值保证单调——服务端各阶段上报口径不一致
- 默认走 Turbo 的 8 步 / CFG 1.0 调度，换权重需要同步改 `index.js` 里的 sigma 表

## 许可

插件代码 MIT。Qwen-Image 2.1 的权重另有其许可（Qwen Research License），生出来的图的使用范围以那个为准。
