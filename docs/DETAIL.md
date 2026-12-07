# 生图工作台

> **前提**：本插件不生成图像，只驱动本机的 `sd-server`（[stable-diffusion.cpp](https://github.com/leejet/stable-diffusion.cpp)）。
> 装完插件之前，机器上得有一个载入 Qwen-Image 2.1 权重、监听 `serverUrl` 的引擎进程；
> 否则面板一直是「已停止」，工具调用会直接报连不上。
> 引擎的部署（CUDA 环境、编译、权重、视觉塔、显存预算）见 [ENGINE.md](ENGINE.md)。

本地 Qwen-Image 2.1 的人机协作面板。它把 `sd-server` 的异步任务接口包成两半：一半是右侧栏里的参数面板，一半是给 agent 用的工具。两半读写同一份草稿和同一个图库。

## 功能

- **共享草稿**：提示词、反向提示词、宽高、步数、CFG、随机种子、批量。面板改动会立刻落到宿主进程的会话草稿里，agent 调用 `image_set_params` 改的是同一份；反之亦然，面板每秒同步一次。
- **双方出图**：面板点「生成」标为「你」，agent 调 `image_generate` 标为「AI」。任务提交到同一个 `sd-server` 队列，排队顺序与进度两边一致。
- **同一图库**：生成结果保存在配置的输出目录，同时缓存在宿主内存里供面板显示。卡片上带作者标记、尺寸、步数和耗时。
- **Turbo 调度**：固定发送 Qwen-Image-2.1-Turbo 的 sigma 表（8 步、CFG 1.0），避免用 SD 的传统默认值把画面烧掉。

## 工具

| 工具 | 作用 |
| --- | --- |
| `image_generate` | 用当前草稿出图；可只对本次调用覆盖字段。返回状态、耗时、文件路径、图片地址和实际参数。 |
| `image_set_params` | 修改共享草稿。人类下一次点「生成」就用新值。 |
| `image_history` | 读取草稿和最近 40 个任务，包括人类从面板发起的那部分。 |

## 配置

```yaml
- id: image-gen
  config:
    serverUrl: http://127.0.0.1:8899   # sd-server 地址
    outputDir: /path/to/out/qwen-image # 生成图落盘目录
    apiKey: ''                          # sd-server 起在 --api-key 时填
```

## 前提与限制

- 需要先起 `sd-server`，并且它已经载入 Qwen-Image-2.1 的模型组件。面板只做转发，不负责加载模型。
- 出图是同步等待的：一次调用会阻塞到任务结束（8 步 1024² 约 10 秒，2048² 约 45 秒）。超过 15 分钟判超时。
- 图片缓存在宿主进程内存里，重启 DSH 后面板里的旧图会消失；磁盘上的文件还在。
- 草稿按会话隔离，不跨会话共享。
- 参考图编辑需要引擎带 `--llm_vision`（视觉塔），且权重里的视觉张量要按 ENGINE.md 拆过一次；不带也能用，只是只能文生图。
- 蒙版、LoRA、ControlNet 还没接。
